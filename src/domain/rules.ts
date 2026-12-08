// Pure business rules: permissions, kanban ordering, dates, streaks.
// No I/O. Used by server services and (where useful) by the UI.

import type { Board, Role, Task, Habit } from "./types";

// ── Permissions ──────────────────────────────────────────────────────────────

export function boardRole(board: Pick<Board, "ownerId" | "owners" | "members">, email: string): Role | null {
  const e = email.toLowerCase();
  if (board.ownerId?.toLowerCase() === e) return "owner";
  if ((board.owners || []).some((x) => x.toLowerCase() === e)) return "editor";
  if ((board.members || []).some((x) => x.toLowerCase() === e)) return "viewer";
  return null;
}

export const canView = (role: Role | null) => role !== null;
export const canEditTasks = (role: Role | null) => role === "owner" || role === "editor";
export const canEditBoard = (role: Role | null) => role === "owner" || role === "editor";
export const canShareBoard = (role: Role | null) => role === "owner" || role === "editor";
export const canDeleteBoard = (role: Role | null) => role === "owner";

export function accessEmails(ownerId: string, owners: string[] = [], members: string[] = []): string[] {
  return [...new Set([ownerId, ...owners, ...members].map((e) => e.trim().toLowerCase()).filter(Boolean))];
}

// ── Kanban ───────────────────────────────────────────────────────────────────

/** The last column counts as "done". */
export function isDoneColumn(board: Pick<Board, "columns">, columnId: string): boolean {
  const cols = board.columns || [];
  return cols.length > 0 && cols[cols.length - 1].id === columnId;
}

export function isTaskDone(task: Pick<Task, "completedDate" | "status">): boolean {
  const s = (task.status || "").toLowerCase();
  return !!task.completedDate || s.includes("done") || s.includes("complete");
}

/** Days before today after which a task leaves the board. The record stays. */
export const BOARD_STALE_DAYS = 45;

/** A task is too old for the board when its due date is more than 45 days ago. Tasks with no due date stay. */
export function isStaleForBoard(task: { dueDate?: string | null }, today: string): boolean {
  const due = (task.dueDate || "").slice(0, 10);
  return !!due && due < addDays(today, -BOARD_STALE_DAYS);
}

/**
 * Move a task to `columnId` at `position`. Returns the tasks whose order or
 * column changed (including the moved task), with new values applied.
 */
export function planMove(tasks: Task[], taskId: string, columnId: string, position: number): Task[] {
  const moving = tasks.find((t) => t.id === taskId);
  if (!moving) return [];
  const byOrder = (a: Task, b: Task) => (a.order ?? 0) - (b.order ?? 0);
  const source = tasks.filter((t) => t.columnId === moving.columnId && t.id !== taskId).sort(byOrder);
  const dest = moving.columnId === columnId ? source : tasks.filter((t) => t.columnId === columnId && t.id !== taskId).sort(byOrder);
  dest.splice(Math.max(0, Math.min(position, dest.length)), 0, { ...moving, columnId });

  const changed = new Map<string, Task>();
  const renumber = (list: Task[], col: string) =>
    list.forEach((t, i) => {
      if (t.id === taskId || t.order !== i || t.columnId !== col) changed.set(t.id, { ...t, order: i, columnId: col });
    });
  renumber(dest, columnId);
  if (moving.columnId !== columnId) renumber(source, moving.columnId);
  return [...changed.values()];
}

// ── Dates ────────────────────────────────────────────────────────────────────

export const DEFAULT_TIMEZONE = "Europe/London";

/** Quarter key for a calendar day, such as 2026-Q4. */
export function quarterKey(day: string): string {
  const month = Number(day.slice(5, 7)) || 1;
  return `${day.slice(0, 4)}-Q${Math.min(4, Math.max(1, Math.ceil(month / 3)))}`;
}

export function quarterLabel(key: string): string {
  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!match) return "Ongoing";
  const span = ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"][Number(match[2]) - 1];
  return `${match[1]} Q${match[2]} (${span})`;
}

/** The previous quarter, this one, and the next three. */
export function quarterOptions(day: string): string[] {
  let year = Number(day.slice(0, 4));
  let quarter = Number(quarterKey(day).slice(6)) - 1;
  if (quarter < 1) {
    quarter = 4;
    year -= 1;
  }
  const out: string[] = [];
  for (let i = 0; i < 5; i++) {
    out.push(`${year}-Q${quarter}`);
    quarter += 1;
    if (quarter > 4) {
      quarter = 1;
      year += 1;
    }
  }
  return out;
}

/** A goal is measured by how many of its tasks are finished. */
export function goalProgress(tasks: Pick<Task, "completedDate" | "status">[]) {
  const total = tasks.length;
  const done = tasks.filter(isTaskDone).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

/** Calendar day (YYYY-MM-DD) of an instant in a time zone. */
export function dayInZone(at: Date | string | number, timeZone = DEFAULT_TIMEZONE): string {
  const d = at instanceof Date ? at : new Date(at);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Hour 0-23 in a time zone. */
export function hourInZone(at: Date, timeZone = DEFAULT_TIMEZONE): number {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).formatToParts(at).find((p) => p.type === "hour");
  const hour = Number(part?.value ?? 0);
  return hour === 24 ? 0 : hour;
}

/** 0 Monday through 6 Sunday, in a time zone. */
export function weekdayInZone(at: Date, timeZone = DEFAULT_TIMEZONE): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(at);
  const idx = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name);
  return idx < 0 ? 0 : idx;
}

export function addDays(dayKey: string, n: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** All days from `from` to `to`, inclusive (max 400). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

export function minutesBetween(start: string, end: string | null, now = Date.now()): number {
  const e = end ? new Date(end).getTime() : now;
  return Math.max(0, Math.round((e - new Date(start).getTime()) / 60000));
}

// ── Habits ───────────────────────────────────────────────────────────────────

/** Monday-based week (YYYY-MM-DD keys) containing `dayKey`. */
export function weekOf(dayKey: string): string[] {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const monday = addDays(dayKey, -dow);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Consecutive days (daily) or weeks (weekly) meeting the target, ending today. Today/this week may still be in progress. */
export function habitStreak(h: Pick<Habit, "frequency" | "target">, counts: Map<string, number>, today: string): number {
  let n = 0;
  if (h.frequency === "weekly") {
    for (let w = 0; w < 52; w++) {
      const total = weekOf(addDays(today, -7 * w)).reduce((s, d) => s + (counts.get(d) || 0), 0);
      if (total >= h.target) n++;
      else if (w > 0) break;
    }
    return n;
  }
  for (let i = 0; i < 366; i++) {
    if ((counts.get(addDays(today, -i)) || 0) >= h.target) n++;
    else if (i > 0) break;
  }
  return n;
}

// ── Learning paths ───────────────────────────────────────────────────────────

// ── Task review: duplicates, related work, why something is still open ───────

const TITLE_STOP = new Set(["the", "and", "for", "with", "from", "this", "that", "your", "into", "onto", "over", "task", "tasks", "work", "trip", "finish", "upload"]);

/** Lower-case title with punctuation collapsed, for duplicate checks. */
export function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function titleTokens(title: string): string[] {
  return [...new Set(titleKey(title).split(" ").filter((w) => w.length >= 4 && !TITLE_STOP.has(w)))];
}

export type ReviewInput = Pick<
  Task,
  "id" | "title" | "status" | "boardId" | "area" | "kind" | "dueDate" | "completedDate" | "updatedAt" | "createdAt" | "timeSpent" | "checklistItems" | "tags" | "priority"
> & {
  boardName?: string;
  okrId?: string | null;
  goalId?: string | null;
  relatedIds?: string[];
  stallNote?: string;
};

export interface BuiltReview {
  open: number;
  done: number;
  dueToday: BuiltReviewItem[];
  stalled: BuiltReviewItem[];
  duplicates: { key: string; tasks: { id: string; title: string; status: string; boardName?: string; done: boolean }[] }[];
}

export interface BuiltReviewItem {
  id: string;
  title: string;
  boardId: string;
  boardName?: string;
  area: Task["area"];
  kind: Task["kind"];
  status: string;
  dueDate?: string | null;
  priority?: Task["priority"];
  reasons: string[];
  related: { id: string; title: string; why: string }[];
}

/** Group open work: same titles, linked or similar tasks, and a plain reason each open task is unfinished. */
export function buildTaskReview(tasks: ReviewInput[], today: string): BuiltReview {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const open = tasks.filter((t) => !isTaskDone(t));
  const doneCount = tasks.length - open.length;

  const byTitle = new Map<string, ReviewInput[]>();
  for (const t of tasks) {
    const key = titleKey(t.title);
    if (!key) continue;
    const list = byTitle.get(key) || [];
    list.push(t);
    byTitle.set(key, list);
  }
  const duplicates = [...byTitle.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => ({
      key,
      tasks: list.map((t) => ({ id: t.id, title: t.title, status: t.status, boardName: t.boardName, done: isTaskDone(t) })),
    }));
  const duplicateIds = new Set(duplicates.flatMap((d) => d.tasks.map((t) => t.id)));

  const tagUse = new Map<string, number>();
  for (const t of tasks) for (const tag of t.tags || []) tagUse.set(tag, (tagUse.get(tag) || 0) + 1);

  const relatedOf = (t: ReviewInput) => {
    const out: { id: string; title: string; why: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string | undefined, why: string) => {
      if (!id || id === t.id || seen.has(id)) return;
      const other = byId.get(id);
      if (!other) return;
      seen.add(id);
      out.push({ id, title: other.title, why });
    };
    for (const id of t.relatedIds || []) add(id, "linked");
    for (const other of tasks) if ((other.relatedIds || []).includes(t.id)) add(other.id, "linked");
    if (t.okrId) for (const other of tasks) if (other.id !== t.id && other.okrId === t.okrId) add(other.id, "same OKR");
    if (t.goalId) for (const other of tasks) if (other.id !== t.id && other.goalId === t.goalId) add(other.id, "same goal");
    const mine = titleTokens(t.title);
    for (const other of tasks) {
      if (other.id === t.id) continue;
      const shared = titleTokens(other.title).filter((w) => mine.includes(w));
      const strong = shared.filter((w) => w.length >= 8);
      if (shared.length >= 2 || strong.length >= 1) add(other.id, `similar title (${shared.join(", ")})`);
    }
    for (const tag of t.tags || []) {
      const n = tagUse.get(tag) || 0;
      if (n < 2 || n > 6) continue;
      for (const other of tasks) if (other.id !== t.id && (other.tags || []).includes(tag)) add(other.id, "same tag");
    }
    return out.slice(0, 5);
  };

  const reasonsOf = (t: ReviewInput) => {
    const reasons: string[] = [];
    if (t.stallNote?.trim()) reasons.push(t.stallNote.trim());
    const due = t.dueDate?.slice(0, 10);
    if (due && due < today) {
      const days = Math.max(1, daysBetween(due, today).length - 1);
      reasons.push(`Overdue by ${days} day${days === 1 ? "" : "s"} (due ${due}), still in ${t.status}.`);
    } else if (!due) {
      reasons.push("No due date, so it never shows up as due.");
    }
    if (duplicateIds.has(t.id)) reasons.push("Another task has the same title.");
    const checklist = t.checklistItems || [];
    const left = checklist.filter((i) => !i.completed);
    if (checklist.length && left.length) reasons.push(`${left.length} of ${checklist.length} checklist items are still open.`);
    if (checklist.length && !left.length) reasons.push("The checklist is finished, but the task is still open.");
    const updated = t.updatedAt?.slice(0, 10);
    if ((t.status || "").toLowerCase().includes("progress") && updated && updated <= addDays(today, -14)) {
      reasons.push(`In progress since ${updated}, with no change in the last two weeks.`);
    }
    const created = t.createdAt?.slice(0, 10);
    if ((t.timeSpent || 0) === 0 && created && created <= addDays(today, -14)) {
      reasons.push("No time has been tracked on it.");
    }
    return reasons;
  };

  const item = (t: ReviewInput): BuiltReviewItem => ({
    id: t.id,
    title: t.title,
    boardId: t.boardId,
    boardName: t.boardName,
    area: t.area,
    kind: t.kind,
    status: t.status,
    dueDate: t.dueDate,
    priority: t.priority,
    reasons: reasonsOf(t),
    related: relatedOf(t),
  });

  const dueToday = open.filter((t) => t.dueDate?.slice(0, 10) === today).map(item);
  const stalled = open
    .filter((t) => t.dueDate?.slice(0, 10) !== today)
    .map(item)
    .filter((t) => t.reasons.length > 0)
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));

  return { open: open.length, done: doneCount, dueToday, stalled, duplicates };
}

/** How a habit is going, and one sentence on what would improve it. */
export function habitAdvice(
  h: Pick<Habit, "frequency" | "target">,
  counts: Map<string, number>,
  today: string
): { streak: number; hits: number; possible: number; advice: string } {
  const streak = habitStreak(h, counts, today);
  if (h.frequency === "weekly") {
    const week = weekOf(today);
    const hits = week.reduce((s, d) => s + (counts.get(d) || 0), 0);
    const any = [...counts.values()].some((n) => n > 0);
    let advice: string;
    if (!any) advice = "No check-ins yet. Log it once this week to start.";
    else if (hits >= h.target) advice = `This week is done (${hits}/${h.target}). Streak ${streak}.`;
    else if (hits === 0) advice = `Nothing logged this week. You need ${h.target} to keep the weekly streak.`;
    else advice = `${hits} of ${h.target} done this week. ${h.target - hits} more keeps the streak.`;
    return { streak, hits, possible: h.target, advice };
  }
  const window = Array.from({ length: 7 }, (_, i) => addDays(today, -6 + i));
  const hits = window.filter((d) => (counts.get(d) || 0) >= h.target).length;
  const any = [...counts.values()].some((n) => n > 0);
  const yesterday = addDays(today, -1);
  const missedYesterday = (counts.get(yesterday) || 0) < h.target;
  let advice: string;
  if (!any) advice = "No check-ins yet. Mark today once you have done it.";
  else if (missedYesterday && streak === 0) advice = `Missed yesterday, so the streak reset. ${hits} of the last 7 days. Do it today to start again.`;
  else if (hits < 4) advice = `Only ${hits} of the last 7 days. Check in before the day ends, or lower the target if it is too high.`;
  else if (missedYesterday) advice = `Streak is ${streak}, and yesterday was missed. Today decides whether it continues. ${hits} of the last 7 days.`;
  else advice = `On track: ${hits} of the last 7 days, streak ${streak}.`;
  return { streak, hits, possible: 7, advice };
}

export function pathProgress(steps: Pick<Task, "completedDate" | "status">[], resources: { done: boolean }[] = []) {
  const stepsDone = steps.filter(isTaskDone).length;
  const resourcesDone = resources.filter((r) => r.done).length;
  const stepsTotal = steps.length;
  const resourcesTotal = resources.length;
  const done = stepsDone + resourcesDone;
  const total = stepsTotal + resourcesTotal;
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    stepsDone,
    stepsTotal,
    resourcesDone,
    resourcesTotal,
  };
}

export interface DigestSections {
  today: boolean;
  overdue: boolean;
  thisWeek: boolean;
}

export interface DigestSourceTask {
  id: string;
  title: string;
  dueDate?: string | null;
  priority?: "low" | "medium" | "high" | "urgent" | null;
  kind?: string;
  area?: string;
  status?: string;
  notes?: string;
  description?: string;
  completedDate?: string | null;
  checklistItems?: { text: string; completed: boolean; role?: string; day?: string; start?: string; end?: string }[];
  relatedIds?: string[];
}

export interface DigestFact {
  id: string;
  title: string;
  bucket: "overdue" | "today" | "week";
  dueDate?: string;
  priority?: string;
  kind?: string;
  area?: string;
  status?: string;
  notes?: string;
  checklistLeft: string[];
  related: string[];
}

const DIGEST_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function clip(text: string | undefined, max: number): string | undefined {
  const clean = (text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function checklistLine(item: NonNullable<DigestSourceTask["checklistItems"]>[number]): string {
  const when = item.start && item.end ? `${item.start} to ${item.end} ` : item.start ? `${item.start} ` : "";
  const role = item.role === "learning" ? "Learning: " : "";
  return `${when}${role}${item.text}`.trim();
}

/** Open tasks for the morning email, capped so the letter stays short. */
export function pickDigestTasks(tasks: DigestSourceTask[], today: string, sections: DigestSections): DigestFact[] {
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const sunday = weekOf(today)[6];
  const open = tasks.filter((t) => !isTaskDone({ ...t, status: t.status || "" }) && t.dueDate);
  const fact = (t: DigestSourceTask, bucket: DigestFact["bucket"]): DigestFact => ({
    id: t.id,
    title: t.title,
    bucket,
    dueDate: t.dueDate?.slice(0, 10),
    priority: t.priority || undefined,
    kind: t.kind,
    area: t.area,
    status: t.status,
    notes: clip(t.notes || t.description, 280),
    checklistLeft: (t.checklistItems || []).filter((i) => !i.completed).slice(0, 5).map(checklistLine),
    related: (t.relatedIds || []).map((id) => titles.get(id)).filter((x): x is string => !!x).slice(0, 3),
  });
  const byRank = (a: DigestSourceTask, b: DigestSourceTask) =>
    (DIGEST_RANK[a.priority || ""] ?? 4) - (DIGEST_RANK[b.priority || ""] ?? 4) ||
    (a.dueDate || "").localeCompare(b.dueDate || "") ||
    a.title.localeCompare(b.title);
  const due = (t: DigestSourceTask) => (t.dueDate || "").slice(0, 10);
  const overdue = sections.overdue ? open.filter((t) => due(t) < today).sort(byRank).slice(0, 8).map((t) => fact(t, "overdue")) : [];
  const todayItems = sections.today ? open.filter((t) => due(t) === today).sort(byRank).slice(0, 12).map((t) => fact(t, "today")) : [];
  const week = sections.thisWeek ? open.filter((t) => due(t) > today && due(t) <= sunday).sort(byRank).slice(0, 12).map((t) => fact(t, "week")) : [];
  return [...overdue, ...todayItems, ...week];
}

/** True when this local day matches the schedule and this period has not been sent.
 * matchHour is false for the once-a-day job, which cannot wake up at an arbitrary hour. */
export function digestIsDue(input: {
  enabled: boolean;
  frequency: "daily" | "weekdays" | "weekly";
  hour: number;
  timezone: string;
  now: Date;
  lastSentOn?: string | null;
  matchHour?: boolean;
}): boolean {
  if (!input.enabled) return false;
  const today = dayInZone(input.now, input.timezone);
  if (input.lastSentOn === today) return false;
  if (input.matchHour !== false && hourInZone(input.now, input.timezone) !== input.hour) return false;
  const dow = weekdayInZone(input.now, input.timezone);
  if (input.frequency === "weekdays" && dow >= 5) return false;
  if (input.frequency === "weekly" && dow !== 0) return false;
  return true;
}
