/**
 * The hub's tool catalog: one definition per tool, used by
 *   - the MCP server (/api/mcp) for Claude, Cursor, ChatGPT and other LLM apps,
 *   - the in-app Gemini chat (/api/v1/chat).
 * Every tool calls a service with the caller, so access rules are identical.
 */
import "server-only";
import { z } from "zod";
import type { Caller, Scope } from "../auth";
import * as S from "@/domain/schemas";
import { isTaskDone } from "@/domain/rules";
import type { LearningPathView, Task } from "@/domain/types";
import * as boards from "../services/boards";
import * as learning from "../services/learning";
import * as time from "../services/time";
import * as daily from "../services/daily";
import { activities, habits, okrs, tags } from "../services/catalog";
import { quickAdd, suggestFields, summariseDay } from "../services/ai";
import * as goals from "../services/goals";

export interface HubTool {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  destructive?: boolean;
  input: z.ZodObject<z.ZodRawShape>;
  run: (caller: Caller, input: any) => Promise<unknown>;
}

const t = <I extends z.ZodObject<z.ZodRawShape>>(def: Omit<HubTool, "input" | "run"> & { input: I; run: (caller: Caller, input: z.infer<I>) => Promise<unknown> }): HubTool => def as HubTool;
const none = z.object({});

/** Compact task shape for LLMs (no HTML descriptions). */
const brief = (x: { id: string; title: string; area?: string; kind?: string; status?: string; dueDate?: string | null; boardName?: string; priority?: string; learningPathId?: string | null; completedDate?: string | null }) => ({
  id: x.id,
  title: x.title,
  area: x.area,
  kind: x.kind,
  status: x.status,
  board: x.boardName,
  due: x.dueDate?.slice(0, 10) || undefined,
  priority: x.priority,
  learningPathId: x.learningPathId || undefined,
  done: isTaskDone({ status: x.status || "", completedDate: x.completedDate }),
});

/** What an assistant needs to answer questions about a path and to update a step. */
function stepForModel(s: Task, goalTitle: Map<string, string>, okrTitle: Map<string, string>) {
  return {
    id: s.id,
    pathOrder: s.pathOrder,
    title: s.title,
    stage: s.stage,
    status: s.status,
    due: s.dueDate?.slice(0, 10),
    done: isTaskDone(s),
    notes: s.notes,
    resourceUrl: s.resourceUrl || undefined,
    goalId: s.goalId || undefined,
    goalTitle: s.goalId ? goalTitle.get(s.goalId) : undefined,
    okrId: s.okrId || undefined,
    okr: s.okrId ? okrTitle.get(s.okrId) : undefined,
    relatedIds: s.relatedIds?.length ? s.relatedIds : undefined,
  };
}

async function pathsForModel(c: Caller) {
  const [paths, goalList, okrList] = await Promise.all([learning.listPaths(c), goals.listGoals(c), okrs.list(c)]);
  const goalTitle = new Map(goalList.map((g) => [g.id, g.title]));
  const okrTitle = new Map(okrList.map((o) => [o.id, o.objective]));
  return paths.map((p) => pathForModel(p, goalTitle, okrTitle));
}

function pathForModel(p: LearningPathView, goalTitle: Map<string, string>, okrTitle: Map<string, string>) {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    area: p.area,
    status: p.status,
    goal: p.goal,
    targetDate: p.targetDate,
    progress: p.progress,
    resources: p.resources,
    steps: p.steps.map((s) => stepForModel(s, goalTitle, okrTitle)),
  };
}

export const hubTools: HubTool[] = [
  // ── Read ──
  t({
    name: "hub_overview",
    title: "Today at a glance",
    description: "Today's date, open task counts by area (work/personal/learning), tasks due today and overdue, the running timer, today's habits and active learning paths. Call this first to orient.",
    scope: "read",
    input: none,
    run: (c) => daily.overview(c),
  }),
  t({
    name: "list_boards",
    title: "List boards",
    description: "Boards you own or that are shared with you: id, name, area, columns and your role (owner/editor/viewer). Task counts per column.",
    scope: "read",
    input: none,
    run: async (c) =>
      (await boards.listBoards(c)).map((b) => ({ id: b.id, name: b.name, area: b.area, role: b.role, sharedWith: [...b.owners, ...b.members], columns: b.columns.map((col) => ({ id: col.id, name: col.name, tasks: col.tasks.length })) })),
  }),
  t({
    name: "review_tasks",
    title: "Review tasks and habits",
    description: "Why open tasks are not done, which titles are duplicates, which tasks are related, what is due today, and how each habit is going. Use this when asked what is stuck, what to finish, or how habits are doing.",
    scope: "read",
    input: none,
    run: (c) => daily.taskReview(c),
  }),
  t({
    name: "list_goals",
    title: "List goals",
    description: "Goals with description, target date, progress (finished tasks / linked tasks), and the tasks that count. kind is outcome or learning. A goal is separate from a learning path's goal sentence.",
    scope: "read",
    input: none,
    run: async (c) =>
      (await goals.listGoals(c)).map((g) => ({
        id: g.id,
        title: g.title,
        description: g.description,
        kind: g.kind,
        area: g.area,
        quarter: g.quarter,
        targetDate: g.targetDate,
        status: g.status,
        progress: g.progress,
        tasks: g.tasks.map((t) => ({ id: t.id, title: t.title, done: t.done })),
      })),
  }),
  t({
    name: "suggest_fields",
    title: "Suggest title and description",
    description: "Draft a title, description and emoji from a rough note for a task, goal, board or tag. Does not save anything.",
    scope: "read",
    input: S.SuggestInput,
    run: (c, i) => suggestFields(c, i),
  }),
  t({
    name: "list_tasks",
    title: "Find tasks",
    description: "Find tasks. Filter by area (work|personal), kind (task|learning|trip|event), state (open|done|all, default open), boardId, learningPathId, dueBefore/dueAfter (YYYY-MM-DD) or text q.",
    scope: "read",
    input: S.TaskQuery.extend({ limit: z.number().int().min(1).max(200).default(50) }),
    run: async (c, i) => (await boards.listTasks(c, i)).map(brief),
  }),
  t({
    name: "get_task",
    title: "Get a task",
    description: "Full details of one task, including notes, checklist and time spent.",
    scope: "read",
    input: z.object({ taskId: z.string() }),
    run: (c, i) => boards.getTask(c, i.taskId),
  }),
  t({
    name: "list_learning_paths",
    title: "List learning paths",
    description: "Learning paths in path order. Each path has a goal sentence, description, target date, resources, and steps. A step has stage, notes, due date, goalId, goal title, okrId and OKR objective when those are set. pathOrder is the order, not the due date. The goal sentence is not a goal record. progress.total counts steps and resources together, so it can be higher than the step list. stepsTotal is the step count. A step due after targetDate is a continuation, not a closeout requirement.",
    scope: "read",
    input: none,
    run: (c) => pathsForModel(c),
  }),
  t({
    name: "get_day",
    title: "Get a day",
    description: "What happened on a day (default today): completed tasks, time by activity, focus minutes, habits, notes, mood and saved summary.",
    scope: "read",
    input: z.object({ date: z.string().optional().describe("YYYY-MM-DD, default today") }),
    run: async (c, i) => daily.dayFacts(c, i.date || (await daily.overview(c)).date),
  }),
  t({
    name: "list_habits",
    title: "List habits",
    description: "Habits with today's status.",
    scope: "read",
    input: none,
    run: async (c) => {
      const [list, o] = await Promise.all([habits.list(c), daily.overview(c)]);
      return list.filter((h) => !h.archived).map((h) => ({ id: h.id, name: h.name, frequency: h.frequency, target: h.target, doneToday: o.habitsToday.find((x) => x.id === h.id)?.done ?? false }));
    },
  }),
  t({
    name: "list_activities",
    title: "List time-tracking activities",
    description: "Activities used for time tracking (like Timeular faces) and the running timer.",
    scope: "read",
    input: none,
    run: async (c) => ({ activities: (await activities.list(c)).filter((a) => !a.archived).map((a) => ({ id: a.id, name: a.name })), running: await time.runningEntry(c) }),
  }),
  t({
    name: "list_okrs",
    title: "List OKRs",
    description: "OKRs that already exist: objective, status, and key result text. Link a task's okrId only when this text matches. Leave okrId empty when nothing matches. Do not invent OKRs.",
    scope: "read",
    input: none,
    run: async (c) =>
      (await okrs.list(c)).map((o) => ({
        id: o.id,
        objective: o.objective,
        status: o.status,
        keyResults: (o.keyResults || []).map((k) => ({ id: k.id, text: k.text, completed: k.completed })),
      })),
  }),
  t({
    name: "list_tags",
    title: "List tags",
    description: "Tags you can put on tasks, with how many tasks use each one. count is the number of tasks. Filter or manage them on the Tags page.",
    scope: "read",
    input: none,
    run: async (c) => {
      const [list, taskList] = await Promise.all([tags.list(c), boards.listTasks(c, { state: "all", limit: 500 })]);
      const counts = new Map<string, number>();
      for (const task of taskList) for (const id of task.tags || []) counts.set(id, (counts.get(id) || 0) + 1);
      return list.map((x) => ({ id: x.id, name: x.name, color: x.color, count: counts.get(x.id) || 0 }));
    },
  }),

  // ── Write ──
  t({
    name: "create_goal",
    title: "Create a goal",
    description: "Create a measurable goal. kind: outcome (a result) or learning (a skill or study goal). Link tasks later with goalId. Quarter like 2026-Q4.",
    scope: "write",
    input: S.GoalInput,
    run: async (c, i) => {
      const g = await goals.createGoal(c, i);
      return { id: g.id, title: g.title, kind: g.kind, quarter: g.quarter, progress: g.progress };
    },
  }),
  t({
    name: "update_goal",
    title: "Update a goal",
    description: "Update a goal. Set status to done when list_goals shows progress at 100 percent. status is active, paused, or done.",
    scope: "write",
    input: S.GoalPatch.extend({ goalId: z.string() }),
    run: async (c, { goalId, ...patch }) => {
      const g = await goals.updateGoal(c, goalId, patch);
      return { id: g.id, title: g.title, status: g.status, progress: g.progress };
    },
  }),
  t({
    name: "create_task",
    title: "Create a task",
    description:
      "Create a task. Always set area: work (job, clients, colleagues) or personal. Iwoot and DevFest London / GDG London volunteering are personal, not work. Google I/O Connect Berlin 2026 is already a completed personal trip. Do not create it again. kind: task (default), learning (study), trip, or event. For an event, put talks and takeaways in checklistItems (role session or learning, with day, start and end). Do not also create separate tasks for those items. Board defaults to your board for that area; give boardId or status (column name) to choose. Dates YYYY-MM-DD.",
    scope: "write",
    input: S.TaskCreate,
    run: async (c, i) => brief(await boards.createTask(c, i)),
  }),
  t({
    name: "quick_add_task",
    title: "Quick add from text",
    description: "Turn a plain-language note into a task with Gemini (area, kind, due date, board and tags are inferred) and save it.",
    scope: "write",
    input: z.object({ text: z.string().min(1).max(2000) }),
    run: async (c, i) => {
      const r = await quickAdd(c, i.text, true);
      return { task: r.task && brief(r.task), draft: r.draft };
    },
  }),
  t({
    name: "update_task",
    title: "Update a task",
    description: "Change a task or learning step: title, notes, dueDate, stage, goalId, okrId, area, kind, priority, checklistItems, or move it by status (column name). Event sessions and learnings are checklist items (role session or learning, completed is the tick). Set okrId only when list_okrs shows a matching objective. Do not mark a step done unless the user says the evidence exists. Google I/O Connect Berlin 2026 is already done. Do not move it back to open unless the user asks.",
    scope: "write",
    input: S.TaskPatch.extend({ taskId: z.string() }),
    run: async (c, { taskId, ...patch }) => brief(await boards.updateTask(c, taskId, patch)),
  }),
  t({
    name: "complete_task",
    title: "Complete a task",
    description: "Mark a task done.",
    scope: "write",
    input: z.object({ taskId: z.string() }),
    run: async (c, i) => brief(await boards.completeTask(c, i.taskId)),
  }),
  t({
    name: "delete_task",
    title: "Delete a task",
    description: "Delete a task permanently. Requires confirm: true. Ask the user first.",
    scope: "write",
    destructive: true,
    input: z.object({ taskId: z.string(), confirm: z.literal(true) }),
    run: (c, i) => boards.deleteTask(c, i.taskId),
  }),
  t({
    name: "create_learning_path",
    title: "Create a learning path",
    description: "Create a learning path (a goal with ordered learning steps). Optionally add steps in the same call.",
    scope: "write",
    input: S.LearningPathInput.omit({ resources: true, boardId: true }).extend({
      steps: z.array(z.string().min(1).max(300)).max(30).default([]).describe("Step titles in order"),
      resources: z.array(z.object({ title: z.string(), url: z.url().optional() })).max(30).default([]),
    }),
    run: async (c, { steps, resources, ...input }) => {
      const path = await learning.createPath(c, { ...input, resources: [] });
      for (const title of steps) await learning.addStep(c, path.id, { title });
      for (const r of resources) await learning.addResource(c, path.id, r);
      return (await pathsForModel(c)).find((p) => p.id === path.id);
    },
  }),
  t({
    name: "update_learning_path",
    title: "Update a learning path",
    description: "Change a path's goal sentence, description, target date, status (active, paused, done), or resources. Does not change steps. Change a step with update_task. Do not mark steps done from here.",
    scope: "write",
    input: S.LearningPathPatch.extend({ learningPathId: z.string() }),
    run: async (c, { learningPathId, ...patch }) => {
      await learning.updatePath(c, learningPathId, patch);
      return (await pathsForModel(c)).find((p) => p.id === learningPathId);
    },
  }),
  t({
    name: "add_learning_step",
    title: "Add a learning step",
    description: "Add an open step to the end of a learning path. Set stage, notes, dueDate, goalId, or okrId when you know them. okrId only when list_okrs has a matching objective.",
    scope: "write",
    input: S.LearningStepInput.extend({ learningPathId: z.string() }),
    run: async (c, { learningPathId, ...step }) => {
      const saved = await learning.addStep(c, learningPathId, step);
      const path = (await pathsForModel(c)).find((p) => p.id === learningPathId);
      return path?.steps.find((s) => s.id === saved.id);
    },
  }),
  t({
    name: "start_timer",
    title: "Start a timer",
    description: "Start tracking time on an activity (by name; created if new) and optionally a task. Stops any running timer.",
    scope: "write",
    input: S.TimerStart,
    run: (c, i) => time.startTimer(c, i),
  }),
  t({
    name: "stop_timer",
    title: "Stop the timer",
    description: "Stop the running timer, optionally adding a note.",
    scope: "write",
    input: z.object({ note: z.string().max(1000).optional() }),
    run: (c, i) => time.stopTimer(c, i.note),
  }),
  t({
    name: "log_time",
    title: "Log time",
    description: "Log time after the fact (ISO start and end with offset, e.g. 2026-12-05T09:00:00Z).",
    scope: "write",
    input: S.TimeEntryInput,
    run: (c, i) => time.createEntry(c, i),
  }),
  t({
    name: "check_in_habit",
    title: "Check in a habit",
    description: "Record a habit for today (by name or id). Returns the new count and streak.",
    scope: "write",
    input: z.object({ name: z.string().optional(), habitId: z.string().optional(), date: z.string().optional(), count: z.number().int().min(0).optional() }),
    run: (c, i) => daily.checkInHabit(c, i),
  }),
  t({
    name: "add_daily_note",
    title: "Add to the daily log",
    description: "Append a note to the daily log (today by default).",
    scope: "write",
    input: z.object({ text: z.string().min(1).max(5000), date: z.string().optional() }),
    run: (c, i) => daily.appendDailyNote(c, i.text, i.date),
  }),
  t({
    name: "summarise_day",
    title: "Summarise a day",
    description: "Write and save a short summary of a day (default today) with Gemini.",
    scope: "write",
    input: z.object({ date: z.string().optional() }),
    run: (c, i) => summariseDay(c, i.date),
  }),
];
