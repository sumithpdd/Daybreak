/** Time tracking (Timeular-style), focus sessions. One running entry at most (end == null). */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, commit, getDoc, newId, nowIso, queryAll } from "../db";
import { badRequest, notFound } from "../errors";
import { dayInZone, daysBetween, minutesBetween } from "@/domain/rules";
import type { FocusSession, TimeEntry } from "@/domain/types";
import type { FocusSessionInput, TimeEntryInput, TimeEntryPatch, TimerStart } from "@/domain/schemas";
import { ACTIVITY_COLORS } from "@/domain/constants";
import { activities } from "./catalog";
import { addTimeToTask } from "./boards";
import { timezoneOf } from "./profile";

export async function listEntries(caller: Caller, from: string, to: string): Promise<TimeEntry[]> {
  const days = daysBetween(from, to);
  if (days.length > 120) throw badRequest("Ask for at most 120 days at a time.");
  const out: TimeEntry[] = [];
  for (let i = 0; i < days.length; i += 30) {
    out.push(...(await queryAll<TimeEntry>(col("timeEntries").where("ownerUid", "==", caller.uid).where("day", "in", days.slice(i, i + 30)))));
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export async function runningEntry(caller: Caller): Promise<TimeEntry | null> {
  const list = await queryAll<TimeEntry>(col("timeEntries").where("ownerUid", "==", caller.uid).where("end", "==", null));
  return list.sort((a, b) => b.start.localeCompare(a.start))[0] || null;
}

async function stopRunning(caller: Caller, at: string, note?: string): Promise<TimeEntry[]> {
  const running = await queryAll<TimeEntry>(col("timeEntries").where("ownerUid", "==", caller.uid).where("end", "==", null));
  const stopped: TimeEntry[] = [];
  await commit(
    running.map((r) => {
      const durationMin = minutesBetween(r.start, at);
      stopped.push({ ...r, end: at, durationMin, note: note ?? r.note });
      return (b) => b.update(col("timeEntries").doc(r.id), clean({ end: at, durationMin, updatedAt: at, note }));
    })
  );
  for (const s of stopped) if (s.taskId) await addTimeToTask(caller, s.taskId, s.durationMin || 0);
  return stopped;
}

async function resolveActivityId(caller: Caller, input: z.infer<typeof TimerStart>): Promise<string | null> {
  if (input.activityId) {
    await activities.get(caller, input.activityId);
    return input.activityId;
  }
  if (!input.activityName) return null;
  const all = await activities.list(caller);
  const match = all.find((a) => a.name.toLowerCase() === input.activityName!.toLowerCase());
  if (match) return match.id;
  const created = await activities.create(caller, { name: input.activityName, color: ACTIVITY_COLORS[all.length % ACTIVITY_COLORS.length], archived: false, order: all.length });
  return created.id;
}

export async function startTimer(caller: Caller, input: z.infer<typeof TimerStart>): Promise<TimeEntry> {
  requireScope(caller, "write");
  const activityId = await resolveActivityId(caller, input);
  const now = nowIso();
  await stopRunning(caller, now);
  const tz = await timezoneOf(caller);
  const entry: TimeEntry = clean({
    id: newId("te"),
    ownerUid: caller.uid,
    activityId,
    taskId: input.taskId || null,
    note: input.note,
    start: now,
    end: null,
    day: dayInZone(now, tz),
    source: "timer",
    createdAt: now,
    updatedAt: now,
  });
  await col("timeEntries").doc(entry.id).set(entry);
  return entry;
}

export async function stopTimer(caller: Caller, note?: string): Promise<{ stopped: TimeEntry[] }> {
  requireScope(caller, "write");
  return { stopped: await stopRunning(caller, nowIso(), note) };
}

export async function createEntry(caller: Caller, input: z.infer<typeof TimeEntryInput>, source: TimeEntry["source"] = "manual"): Promise<TimeEntry> {
  requireScope(caller, "write");
  if (new Date(input.end) <= new Date(input.start)) throw badRequest("end must be after start");
  const tz = await timezoneOf(caller);
  const now = nowIso();
  const start = new Date(input.start).toISOString();
  const end = new Date(input.end).toISOString();
  const entry: TimeEntry = clean({
    ...input,
    id: newId("te"),
    ownerUid: caller.uid,
    activityId: input.activityId || null,
    start,
    end,
    durationMin: minutesBetween(start, end),
    day: dayInZone(start, tz),
    source,
    createdAt: now,
    updatedAt: now,
  });
  await col("timeEntries").doc(entry.id).set(entry);
  if (entry.taskId) await addTimeToTask(caller, entry.taskId, entry.durationMin || 0);
  return entry;
}

export async function updateEntry(caller: Caller, id: string, patch: z.infer<typeof TimeEntryPatch>): Promise<TimeEntry> {
  requireScope(caller, "write");
  const e = await getDoc<TimeEntry>("timeEntries", id);
  if (!e || e.ownerUid !== caller.uid) throw notFound("Time entry");
  const next: TimeEntry = { ...e, ...patch, updatedAt: nowIso() } as TimeEntry;
  if (patch.start || patch.end) {
    next.start = new Date(next.start).toISOString();
    if (next.end) next.end = new Date(next.end).toISOString();
    next.durationMin = next.end ? minutesBetween(next.start, next.end) : undefined;
    next.day = dayInZone(next.start, await timezoneOf(caller));
  }
  await col("timeEntries").doc(id).set(clean(next));
  return next;
}

export async function deleteEntry(caller: Caller, id: string) {
  requireScope(caller, "write");
  const e = await getDoc<TimeEntry>("timeEntries", id);
  if (!e || e.ownerUid !== caller.uid) throw notFound("Time entry");
  await col("timeEntries").doc(id).delete();
  return { deleted: true };
}

/** A finished focus block is stored as a focus session and as tracked time. */
export async function logFocus(caller: Caller, input: z.infer<typeof FocusSessionInput>): Promise<FocusSession> {
  requireScope(caller, "write");
  const now = nowIso();
  const session: FocusSession = clean({ ...input, id: newId("focus"), ownerUid: caller.uid, createdAt: now, updatedAt: now });
  await col("focusSessions").doc(session.id).set(session);
  if (input.actualMin > 0) {
    await createEntry(caller, { activityId: input.activityId, taskId: input.taskId, note: "Focus session", start: input.start, end: input.end }, "focus");
  }
  return session;
}
