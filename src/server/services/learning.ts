/**
 * Learning paths: a goal with ordered learning tasks (steps) and resource links.
 * Steps are ordinary tasks (kind "learning", learningPathId set) on the path's
 * board, so they show on Kanban, calendar and in time tracking too.
 */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, commit, getDoc, newId, nowIso, queryAll, queryIn } from "../db";
import { forbidden, notFound } from "../errors";
import { pathProgress } from "@/domain/rules";
import type { LearningPath, LearningPathView, Task } from "@/domain/types";
import type { LearningPathInput, LearningPathPatch, LearningStepInput } from "@/domain/schemas";
import { createBoard, createTask, listBoards } from "./boards";

const canSee = (p: LearningPath, c: Caller) => p.ownerUid === c.uid || (p.sharedWith || []).includes(c.email);

async function pathFor(caller: Caller, id: string, write = false): Promise<LearningPath> {
  const p = await getDoc<LearningPath>("learningPaths", id);
  if (!p || !canSee(p, caller)) throw notFound("Learning path");
  if (write && p.ownerUid !== caller.uid) throw forbidden("Only the path's owner can change it.");
  return p;
}

function view(p: LearningPath, steps: Task[]): LearningPathView {
  const sorted = [...steps].sort((a, b) => (a.pathOrder ?? 0) - (b.pathOrder ?? 0));
  return { ...p, steps: sorted, progress: pathProgress(sorted, p.resources) };
}

/** Find or create the caller's "Learning" board. */
async function learningBoardId(caller: Caller, area: "work" | "personal"): Promise<string> {
  const boards = await listBoards(caller, { withTasks: false });
  const existing = boards.find((b) => b.role === "owner" && b.name === "Learning");
  if (existing) return existing.id;
  const created = await createBoard(caller, { name: "Learning", area, columns: [{ name: "Up next" }, { name: "Learning" }, { name: "Done" }], owners: [], members: [] });
  return created.id;
}

export async function listPaths(caller: Caller): Promise<LearningPathView[]> {
  const [mine, shared] = await Promise.all([
    queryAll<LearningPath>(col("learningPaths").where("ownerUid", "==", caller.uid)),
    queryAll<LearningPath>(col("learningPaths").where("sharedWith", "array-contains", caller.email)),
  ]);
  const paths = [...new Map([...mine, ...shared].map((p) => [p.id, p])).values()];
  const steps = await queryIn<Task>("tasks", "learningPathId", paths.map((p) => p.id));
  return paths
    .map((p) => view(p, steps.filter((s) => s.learningPathId === p.id)))
    .sort((a, b) => (a.status === b.status ? a.title.localeCompare(b.title) : a.status === "active" ? -1 : 1));
}

export async function getPath(caller: Caller, id: string): Promise<LearningPathView> {
  const p = await pathFor(caller, id);
  const steps = await queryAll<Task>(col("tasks").where("learningPathId", "==", id));
  return view(p, steps);
}

export async function createPath(caller: Caller, input: z.infer<typeof LearningPathInput>): Promise<LearningPathView> {
  requireScope(caller, "write");
  const boardId = input.boardId || (await learningBoardId(caller, input.area));
  const now = nowIso();
  const id = newId("path");
  const path: LearningPath = clean({ ...input, id, boardId, ownerUid: caller.uid, sharedWith: [], createdAt: now, updatedAt: now });
  await col("learningPaths").doc(id).set(path);
  return view(path, []);
}

export async function updatePath(caller: Caller, id: string, patch: z.infer<typeof LearningPathPatch> & { sharedWith?: string[] }): Promise<LearningPathView> {
  requireScope(caller, "write");
  const p = await pathFor(caller, id, true);
  const next = clean({ ...p, ...patch, id, ownerUid: p.ownerUid, updatedAt: nowIso() });
  await col("learningPaths").doc(id).set(next);
  return getPath(caller, id);
}

/** Deletes the path. Its steps stay as normal learning tasks. */
export async function deletePath(caller: Caller, id: string) {
  requireScope(caller, "write");
  await pathFor(caller, id, true);
  const steps = await queryAll<Task>(col("tasks").where("learningPathId", "==", id));
  await commit([...steps.map((s) => (b: FirebaseFirestore.WriteBatch) => b.update(col("tasks").doc(s.id), { learningPathId: null })), (b) => b.delete(col("learningPaths").doc(id))]);
  return { deleted: true, stepsKept: steps.length };
}

export async function addStep(caller: Caller, pathId: string, input: z.infer<typeof LearningStepInput>): Promise<Task> {
  const p = await pathFor(caller, pathId, true);
  const count = await col("tasks").where("learningPathId", "==", pathId).count().get();
  return createTask(caller, {
    ...input,
    boardId: p.boardId,
    area: p.area,
    kind: "learning",
    learningPathId: pathId,
    pathOrder: count.data().count,
  });
}

export async function addResource(caller: Caller, pathId: string, input: { title: string; url?: string }) {
  const p = await pathFor(caller, pathId, true);
  const resources = [...(p.resources || []), { id: newId("res"), title: input.title, url: input.url, done: false }];
  return updatePath(caller, pathId, { resources });
}
