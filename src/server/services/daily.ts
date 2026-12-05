/** Habit check-ins, daily log, overview and the day's facts (used by AI summaries). */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, getDoc, nowIso, queryAll } from "../db";
import { addDays, buildTaskReview, dayInZone, habitAdvice, habitStreak, isTaskDone, minutesBetween } from "@/domain/rules";
import type { DailyLog, HabitLog, Overview, TaskReview } from "@/domain/types";
import type { DailyLogInput } from "@/domain/schemas";
import { activities, habits } from "./catalog";
import { listTasks } from "./boards";
import { listEntries, runningEntry } from "./time";
import { listPaths } from "./learning";
import { timezoneOf } from "./profile";

// ── Habits ───────────────────────────────────────────────────────────────────

export async function listHabitLogs(caller: Caller, from: string, to: string): Promise<HabitLog[]> {
  const all = await queryAll<HabitLog>(col("habitLogs").where("ownerUid", "==", caller.uid));
  return all.filter((l) => l.date >= from && l.date <= to);
}

export async function setHabitCount(caller: Caller, habitId: string, date: string, count: number) {
  requireScope(caller, "write");
  await habits.get(caller, habitId);
  const ref = col("habitLogs").doc(`${caller.uid}_${habitId}_${date}`);
  if (count <= 0) await ref.delete();
  else await ref.set({ ownerUid: caller.uid, habitId, date, count, updatedAt: nowIso() });
  return { habitId, date, count: Math.max(0, count) };
}

/** Check in a habit for today (or a date), by id or name. Adds 1 unless count is given. */
export async function checkInHabit(caller: Caller, input: { habitId?: string; name?: string; date?: string; count?: number }) {
  const list = await habits.list(caller);
  const habit = input.habitId ? list.find((h) => h.id === input.habitId) : list.find((h) => h.name.toLowerCase() === (input.name || "").toLowerCase());
  if (!habit) throw new Error(`No habit ${input.habitId || `"${input.name}"`}. Habits: ${list.map((h) => h.name).join(", ") || "none"}.`);
  const date = input.date || dayInZone(new Date(), await timezoneOf(caller));
  const logs = await listHabitLogs(caller, addDays(date, -400), date);
  const current = logs.find((l) => l.habitId === habit.id && l.date === date)?.count || 0;
  const result = await setHabitCount(caller, habit.id, date, input.count ?? current + 1);
  const counts = new Map(logs.filter((l) => l.habitId === habit.id).map((l) => [l.date, l.count]));
  counts.set(date, result.count);
  return { ...result, habit: habit.name, streak: habitStreak(habit, counts, dayInZone(new Date(), await timezoneOf(caller))) };
}

// ── Daily log ────────────────────────────────────────────────────────────────

export async function getDailyLog(caller: Caller, date: string): Promise<DailyLog | null> {
  return getDoc<DailyLog>("dailyLogs", `${caller.uid}_${date}`);
}

export async function saveDailyLog(caller: Caller, date: string, input: z.infer<typeof DailyLogInput> & { summary?: string; summaryModel?: string }): Promise<DailyLog> {
  requireScope(caller, "write");
  const id = `${caller.uid}_${date}`;
  const current = (await getDoc<DailyLog>("dailyLogs", id)) || { id, ownerUid: caller.uid, date, notes: "", updatedAt: "" };
  const next: DailyLog = clean({ ...current, ...input, id, ownerUid: caller.uid, date, updatedAt: nowIso() });
  await col("dailyLogs").doc(id).set(next);
  return next;
}

/** Append a line to a day's notes (used by MCP and chat). */
export async function appendDailyNote(caller: Caller, text: string, date?: string) {
  const d = date || dayInZone(new Date(), await timezoneOf(caller));
  const current = await getDailyLog(caller, d);
  const notes = [current?.notes, text].filter(Boolean).join("\n");
  return saveDailyLog(caller, d, { notes });
}

/** Everything that happened on a day: completed tasks, time by activity, habits, notes. */
export async function dayFacts(caller: Caller, date: string) {
  const [tasksAll, entries, acts, habitList, logs, log] = await Promise.all([
    listTasks(caller, { state: "all", limit: 500 }),
    listEntries(caller, date, date),
    activities.list(caller),
    habits.list(caller),
    listHabitLogs(caller, date, date),
    getDailyLog(caller, date),
  ]);
  const tz = await timezoneOf(caller);
  const names = new Map(acts.map((a) => [a.id, a.name]));
  const byActivity = new Map<string, number>();
  for (const e of entries) {
    const k = names.get(e.activityId || "") || "No activity";
    byActivity.set(k, (byActivity.get(k) || 0) + (e.durationMin ?? minutesBetween(e.start, e.end)));
  }
  const soon = addDays(date, 3);
  return {
    date,
    completedTasks: tasksAll.filter((t) => t.completedDate && dayInZone(t.completedDate, tz) === date).map((t) => ({ id: t.id, title: t.title, area: t.area, kind: t.kind, board: t.boardName })),
    openTasksDueSoon: tasksAll
      .filter((t) => !isTaskDone(t) && t.dueDate && t.dueDate.slice(0, 10) <= soon)
      .slice(0, 30)
      .map((t) => ({ id: t.id, title: t.title, due: t.dueDate?.slice(0, 10), area: t.area })),
    timeByActivity: [...byActivity.entries()].map(([name, minutes]) => ({ name, minutes })).sort((a, b) => b.minutes - a.minutes),
    trackedMin: [...byActivity.values()].reduce((s, m) => s + m, 0),
    focusMin: entries.filter((e) => e.source === "focus").reduce((s, e) => s + (e.durationMin || 0), 0),
    habits: habitList.filter((h) => !h.archived).map((h) => ({ name: h.name, done: logs.some((l) => l.habitId === h.id && l.count >= h.target) })),
    notes: log?.notes || "",
    mood: log?.mood ?? null,
    summary: log?.summary,
  };
}

// ── Overview (dashboard, MCP hub_overview) ───────────────────────────────────

/** Open tasks with why they are unfinished, duplicate titles, related work, and habit trends. */
export async function taskReview(caller: Caller): Promise<TaskReview> {
  const tz = await timezoneOf(caller);
  const today = dayInZone(new Date(), tz);
  const [tasks, habitList, logs] = await Promise.all([
    listTasks(caller, { state: "all", limit: 500 }),
    habits.list(caller),
    listHabitLogs(caller, addDays(today, -40), today),
  ]);
  const built = buildTaskReview(tasks, today);
  return {
    date: today,
    ...built,
    habits: habitList
      .filter((h) => !h.archived)
      .map((h) => {
        const counts = new Map(logs.filter((l) => l.habitId === h.id).map((l) => [l.date, l.count]));
        return { id: h.id, name: h.name, icon: h.icon, frequency: h.frequency, ...habitAdvice(h, counts, today) };
      }),
  };
}

export async function overview(caller: Caller): Promise<Overview> {
  const tz = await timezoneOf(caller);
  const today = dayInZone(new Date(), tz);
  const [open, running, entries, habitList, logs, paths, acts] = await Promise.all([
    listTasks(caller, { state: "open", limit: 500 }),
    runningEntry(caller),
    listEntries(caller, today, today),
    habits.list(caller),
    listHabitLogs(caller, today, today),
    listPaths(caller),
    activities.list(caller),
  ]);
  const pick = ({ id, title, boardId, area, kind, dueDate }: (typeof open)[number]) => ({ id, title, boardId, area, kind, dueDate });
  return {
    date: today,
    openTasks: {
      total: open.length,
      work: open.filter((t) => t.area === "work").length,
      personal: open.filter((t) => (t.area || "personal") === "personal").length,
      learning: open.filter((t) => t.kind === "learning").length,
    },
    dueToday: open.filter((t) => t.dueDate?.slice(0, 10) === today).map(pick),
    overdue: open.filter((t) => t.dueDate && t.dueDate.slice(0, 10) < today).map(pick),
    runningTimer: running ? { ...running, activityName: acts.find((a) => a.id === running.activityId)?.name } : null,
    trackedTodayMin: entries.reduce((s, e) => s + (e.durationMin ?? minutesBetween(e.start, e.end)), 0),
    habitsToday: habitList.filter((h) => !h.archived && h.frequency === "daily").map((h) => ({ id: h.id, name: h.name, done: logs.some((l) => l.habitId === h.id && l.count >= h.target) })),
    learningPaths: paths.filter((p) => p.status === "active").map((p) => ({ id: p.id, title: p.title, percent: p.progress.percent })),
  };
}
