/** Goals you can measure. Progress is how many linked tasks are finished. */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { dayInZone, goalProgress, isTaskDone, quarterKey } from "@/domain/rules";
import type { Goal, GoalView, Task } from "@/domain/types";
import type { GoalInput, GoalPatch } from "@/domain/schemas";
import { goalRecords } from "./catalog";
import { listTasks } from "./boards";
import { timezoneOf } from "./profile";

function view(goal: Goal, tasks: Task[]): GoalView {
  const mine = tasks.filter((t) => t.goalId === goal.id);
  return {
    ...goal,
    progress: goalProgress(mine),
    tasks: mine.map((t) => ({ id: t.id, title: t.title, status: t.status, done: isTaskDone(t), boardId: t.boardId })),
  };
}

export async function listGoals(caller: Caller): Promise<GoalView[]> {
  const [items, tasks] = await Promise.all([goalRecords.list(caller), listTasks(caller, { state: "all", limit: 500 })]);
  return items.map((g) => view(g, tasks));
}

export async function getGoal(caller: Caller, id: string): Promise<GoalView> {
  const [goal, tasks] = await Promise.all([goalRecords.get(caller, id), listTasks(caller, { state: "all", limit: 500 })]);
  return view(goal, tasks);
}

export async function createGoal(caller: Caller, input: z.infer<typeof GoalInput>): Promise<GoalView> {
  const quarter = input.quarter === null ? null : input.quarter || quarterKey(dayInZone(new Date(), await timezoneOf(caller)));
  return view(await goalRecords.create(caller, { ...input, quarter }), []);
}

export async function updateGoal(caller: Caller, id: string, patch: z.infer<typeof GoalPatch>): Promise<GoalView> {
  const goal = await goalRecords.update(caller, id, patch);
  const tasks = await listTasks(caller, { state: "all", limit: 500 });
  return view(goal, tasks);
}

export async function deleteGoal(caller: Caller, id: string) {
  return goalRecords.remove(caller, id);
}
