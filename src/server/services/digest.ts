/** Morning email: what is happening, why it matters, and how to finish it. */
import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Caller } from "../auth";
import { allowedEmails } from "../auth";
import { geminiProvider, thinkingOptions, withModelFallback } from "../ai/gemini";
import { col, queryAll, nowIso } from "../db";
import { emailConfigured, sendEmail } from "../email";
import { HubError } from "../errors";
import { habits } from "./catalog";
import { listHabitLogs } from "./daily";
import { listTasks } from "./boards";
import { getProfile } from "./profile";
import {
  dayInZone,
  digestIsDue,
  pickDigestTasks,
  type DigestFact,
} from "@/domain/rules";
import type { Profile } from "@/domain/types";

const Letter = z.object({
  subject: z.string().max(140),
  happening: z.string().max(900),
  items: z.array(z.object({
    taskId: z.string(),
    why: z.string().max(500),
    finish: z.string().max(500),
  })).max(32),
  closing: z.string().max(400),
});

export interface DigestLetter {
  subject: string;
  happening: string;
  items: { taskId: string; title: string; dueDate?: string; why: string; finish: string }[];
  closing: string;
  habits: string[];
  date: string;
  model?: string;
}

function fallbackItem(fact: DigestFact): { taskId: string; why: string; finish: string } {
  const when = fact.bucket === "overdue"
    ? `It was due ${fact.dueDate} and is still ${fact.status || "open"}.`
    : fact.bucket === "today"
      ? "It is due today."
      : `It is due ${fact.dueDate}, later this week.`;
  const weight = fact.priority === "urgent" || fact.priority === "high" ? ` Priority is ${fact.priority}.` : "";
  const why = `${when}${weight}`.trim();
  const finish = fact.checklistLeft[0]
    ? `Start with the open item: ${fact.checklistLeft[0]}.`
    : "Open the task and do the next step written in the notes.";
  return { taskId: fact.id, why, finish };
}

function publicBase(): string {
  return (process.env.HUB_PUBLIC_URL || "").replace(/\/$/, "");
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderDigest(letter: DigestLetter): { text: string; html: string } {
  const base = publicBase();
  const lines = [letter.happening, ""];
  for (const item of letter.items) {
    lines.push(item.title + (item.dueDate ? ` (due ${item.dueDate})` : ""));
    lines.push(`Why: ${item.why}`);
    lines.push(`To finish: ${item.finish}`);
    if (base) lines.push(`${base}/board?task=${item.taskId}`);
    lines.push("");
  }
  if (letter.habits.length) {
    lines.push("Habits still open today:");
    for (const h of letter.habits) lines.push(`- ${h}`);
    lines.push("");
  }
  lines.push(letter.closing);
  const text = lines.join("\n");

  const items = letter.items.map((item) => {
    const link = base ? `<p><a href="${esc(`${base}/board?task=${item.taskId}`)}">Open this task</a></p>` : "";
    return `<h2 style="font-size:16px;margin:20px 0 6px">${esc(item.title)}</h2>
      <p style="margin:0 0 6px;color:#444">${item.dueDate ? `Due ${esc(item.dueDate)}` : ""}</p>
      <p style="margin:0 0 6px"><strong>Why it matters.</strong> ${esc(item.why)}</p>
      <p style="margin:0 0 6px"><strong>To finish.</strong> ${esc(item.finish)}</p>
      ${link}`;
  }).join("");
  const habits = letter.habits.length
    ? `<p><strong>Habits still open today.</strong> ${esc(letter.habits.join(", "))}</p>`
    : "";
  const html = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.45;color:#1a1a1a;max-width:640px">
    <p>${esc(letter.happening)}</p>
    ${items}
    ${habits}
    <p>${esc(letter.closing)}</p>
  </div>`;
  return { text, html };
}

async function factsFor(caller: Caller) {
  const profile = await getProfile(caller);
  const tz = profile.timezone || "Europe/London";
  const today = dayInZone(new Date(), tz);
  const sections = profile.digest?.sections || { today: true, overdue: true, thisWeek: true, habits: true };
  const tasks = await listTasks(caller, { state: "open", limit: 500 });
  const picked = pickDigestTasks(tasks, today, sections);
  let habitNames: string[] = [];
  if (sections.habits) {
    const [list, logs] = await Promise.all([habits.list(caller), listHabitLogs(caller, today, today)]);
    habitNames = list
      .filter((h) => !h.archived && h.frequency === "daily")
      .filter((h) => !logs.some((l) => l.habitId === h.id && l.count >= h.target))
      .map((h) => h.name);
  }
  return { profile, today, tz, sections, picked, habitNames };
}

async function writeLetter(caller: Caller): Promise<DigestLetter> {
  const { today, tz, picked, habitNames, profile } = await factsFor(caller);
  const frequency = profile.digest?.frequency || "weekdays";
  if (!picked.length && !habitNames.length) {
    return {
      subject: `Daybreak ${today}: nothing due`,
      happening: "Nothing in the sections you asked for is due today or later this week, and there is no open daily habit.",
      items: [],
      closing: "Use the day for whatever is not on the board.",
      habits: [],
      date: today,
    };
  }
  const prompt = `Write a morning email for one person. Today is ${today} (${tz}). The digest is ${frequency}.
Plain British English. No markdown, no bullet characters, no dash used as a break in a sentence.
Use only the facts. Do not invent meetings, people, money, tickets, or progress.
subject: one line about what needs attention.
happening: two or three sentences on what is going on today and through Sunday. Name the real tasks.
items: one object per fact, using that task's id. why: why it matters now, from the due date, priority, notes, kind, and open checklist. If the notes do not say, say it is due and what is still open. finish: the next concrete action that would complete it or move it, taken from the open checklist or the notes. One or two sentences.
closing: one sentence on what to do first.
If a fact is an event, the checklist lines are the sessions or learnings to tick.

Facts:
${JSON.stringify({ tasks: picked, habitsStillOpen: habitNames })}`;

  const { result, model } = await withModelFallback(async (modelId, abortSignal) => {
    const { output } = await generateText({
      model: geminiProvider()(modelId),
      abortSignal,
      providerOptions: thinkingOptions(modelId),
      output: Output.object({ schema: Letter }),
      prompt,
    });
    return output;
  });

  const byId = new Map(result.items.map((item) => [item.taskId, item]));
  const items = picked.map((fact) => {
    const written = byId.get(fact.id);
    const plain = fallbackItem(fact);
    return {
      taskId: fact.id,
      title: fact.title,
      dueDate: fact.dueDate,
      why: (written?.why || plain.why).trim(),
      finish: (written?.finish || plain.finish).trim(),
    };
  });
  return {
    subject: result.subject.trim() || `Daybreak ${today}`,
    happening: result.happening.trim(),
    items,
    closing: result.closing.trim(),
    habits: habitNames,
    date: today,
    model,
  };
}

export async function digestStatus(caller: Caller) {
  const profile = await getProfile(caller);
  return {
    emailConfigured: emailConfigured(),
    to: caller.email,
    digest: profile.digest || null,
    lastSentOn: profile.digestLastSentOn || null,
  };
}

export async function previewDigest(caller: Caller): Promise<DigestLetter> {
  return writeLetter(caller);
}

export async function sendDigest(caller: Caller): Promise<DigestLetter & { to: string }> {
  if (!emailConfigured()) {
    throw new HubError("Email isn't set up yet. Add HUB_RESEND_API_KEY and HUB_EMAIL_FROM on the server.", 503);
  }
  const letter = await writeLetter(caller);
  const rendered = renderDigest(letter);
  await sendEmail({ to: caller.email, subject: letter.subject, text: rendered.text, html: rendered.html });
  await col("users").doc(caller.uid).set({ digestLastSentOn: letter.date, updatedAt: nowIso() }, { merge: true });
  return { ...letter, to: caller.email };
}

/** Hourly job. Sends only for people who turned the digest on and whose local hour matches. */
export async function runDueDigests(now = new Date()): Promise<{ sent: number; skipped: number; failed: number; reason?: string }> {
  if (!emailConfigured()) return { sent: 0, skipped: 0, failed: 0, reason: "email not configured" };
  const allowed = new Set(allowedEmails());
  const profiles = await queryAll<Profile>(col("users").where("digest.enabled", "==", true));
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const profile of profiles) {
    const email = (profile.email || "").toLowerCase();
    if (!email || (allowed.size && !allowed.has(email)) || !profile.digest?.enabled) {
      skipped += 1;
      continue;
    }
    const due = digestIsDue({
      enabled: true,
      frequency: profile.digest.frequency,
      hour: profile.digest.hour,
      timezone: profile.timezone || "Europe/London",
      now,
      lastSentOn: profile.digestLastSentOn,
      matchHour: false,
    });
    if (!due) {
      skipped += 1;
      continue;
    }
    const caller: Caller = {
      uid: profile.ownerUid || profile.id,
      email: profile.email,
      name: profile.name,
      scopes: ["read", "write"],
      via: "token",
      source: "api",
    };
    try {
      await sendDigest(caller);
      sent += 1;
    } catch (e) {
      failed += 1;
      console.error(`[digest] ${email}`, e instanceof HubError ? e.message : e);
    }
  }
  return { sent, skipped, failed };
}
