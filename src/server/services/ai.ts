/** Gemini features that aren't chat: quick add and day summaries. */
import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Caller } from "../auth";
import { geminiProvider, thinkingOptions, withModelFallback } from "../ai/gemini";
import { dayInZone } from "@/domain/rules";
import { Area, Kind, Priority } from "@/domain/schemas";
import type { Task } from "@/domain/types";
import { createTask, listBoards } from "./boards";
import { tags as tagService } from "./catalog";
import { listPaths } from "./learning";
import { dayFacts, saveDailyLog } from "./daily";
import { timezoneOf } from "./profile";

const Draft = z.object({
  title: z.string().describe("Short imperative task title, under 80 characters"),
  area: Area,
  kind: Kind,
  priority: Priority.nullable(),
  dueDate: z.string().nullable().describe("YYYY-MM-DD or null"),
  boardName: z.string().nullable().describe("Exactly one of the given board names, or null"),
  learningPathTitle: z.string().nullable().describe("Exactly one of the given learning path titles, or null"),
  tags: z.array(z.string()).describe("Only names from the given tag list"),
  timeEstimateMin: z.number().int().nullable(),
  notes: z.string().nullable(),
});
export type QuickAddDraft = z.infer<typeof Draft>;

export async function quickAdd(caller: Caller, text: string, create: boolean): Promise<{ draft: QuickAddDraft; task?: Task; model: string }> {
  const [boards, tagList, paths, tz] = await Promise.all([listBoards(caller, { withTasks: false }), tagService.list(caller), listPaths(caller), timezoneOf(caller)]);
  const editable = boards.filter((b) => b.role !== "viewer");
  const today = dayInZone(new Date(), tz);
  const prompt = `Today is ${today} (${tz}). Turn the user's note into one task.
area: "work" for job, client, or colleague things, otherwise "personal". Iwoot (the app being built) and DevFest London / GDG London volunteering are personal. Google I/O Connect Berlin 2026 is already a completed personal trip. Do not create it again.
kind: "learning" for studying, courses, reading to learn, certifications; "trip" for travel; else "task".
Boards (pick the best fit or null): ${editable.map((b) => `${b.name} [${b.area}]`).join("; ") || "none"}.
Learning paths (only if clearly related): ${paths.map((p) => p.title).join("; ") || "none"}.
Tags (only these): ${tagList.map((t) => t.name).join(", ") || "none"}.
Resolve relative dates against today.

Note:
"""${text}"""`;

  const { result: draft, model } = await withModelFallback(async (modelId, abortSignal) => {
    const { output } = await generateText({ model: geminiProvider()(modelId), abortSignal, providerOptions: thinkingOptions(modelId), output: Output.object({ schema: Draft }), prompt });
    return output;
  });

  if (!create) return { draft, model };
  const board = editable.find((b) => b.name === draft.boardName);
  const path = paths.find((p) => p.title === draft.learningPathTitle && p.ownerUid === caller.uid);
  const task = await createTask(caller, {
    title: draft.title,
    area: draft.area,
    kind: path ? "learning" : draft.kind,
    priority: draft.priority || undefined,
    dueDate: draft.dueDate,
    boardId: path ? path.boardId : board?.id,
    learningPathId: path?.id,
    notes: draft.notes || undefined,
    timeEstimate: draft.timeEstimateMin || undefined,
    tags: tagList.filter((t) => draft.tags.includes(t.name)).map((t) => t.id),
  });
  return { draft, task, model };
}

const Suggestion = z.object({
  title: z.string().describe("A clear short title"),
  description: z.string().describe("Two or three plain sentences. No HTML."),
  icon: z.string().nullable().describe("One emoji that fits, or null"),
});

/** Draft a title, description, and optional icon from a rough note. Does not save anything. */
export async function suggestFields(caller: Caller, input: { subject: "task" | "goal" | "board" | "tag"; text: string; field?: "title" | "description" | "all" }) {
  void caller;
  const prompt = `Turn this rough note into copy for a ${input.subject}.
Plain British English. No markdown.
title: short and specific, under 80 characters. For a tag, one or two words.
description: what "done" looks like, under 400 characters. Empty string if a tag.
icon: one emoji, or null if none fits.
The user asked for the ${input.field || "all"} field, but still return all three.

Note:
"""${input.text}"""`;
  const { result, model } = await withModelFallback(async (modelId, abortSignal) => {
    const { output } = await generateText({ model: geminiProvider()(modelId), abortSignal, providerOptions: thinkingOptions(modelId), output: Output.object({ schema: Suggestion }), prompt });
    return output;
  });
  return { title: result.title.trim(), description: result.description.trim(), icon: result.icon?.trim().slice(0, 8) || null, model };
}

export async function summariseDay(caller: Caller, date?: string) {
  const d = date || dayInZone(new Date(), await timezoneOf(caller));
  const facts = await dayFacts(caller, d);
  const prompt = `Write a short end-of-day summary for ${d}.
Plain, direct British English. No headings. Three short paragraphs:
1. What got done (group related items, separate work and personal; mention total tracked time).
2. Where the time went and which habits were kept or missed.
3. Two or three concrete suggestions for tomorrow from the open tasks due soon.
Only use the data. Under 180 words.

Data:
${JSON.stringify({ ...facts, summary: undefined }, null, 1)}`;
  const { result: summary, model } = await withModelFallback(async (modelId, abortSignal) => {
    const { text } = await generateText({ model: geminiProvider()(modelId), abortSignal, providerOptions: thinkingOptions(modelId), prompt });
    return text.trim();
  });
  await saveDailyLog(caller, d, { summary, summaryModel: model });
  return { date: d, summary, model };
}
