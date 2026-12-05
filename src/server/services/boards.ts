/**
 * Boards and tasks. Boards are shared by email:
 *   ownerId = owner (full control), owners[] = editors, members[] = viewers.
 * Tasks inherit access from their board.
 */
import "server-only";
import type { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, commit, getDoc, newId, nowIso, queryAll, queryIn } from "../db";
import { badRequest, forbidden, notFound } from "../errors";
import { accessEmails, boardRole, canDeleteBoard, canEditBoard, canEditTasks, canShareBoard, dayInZone, DEFAULT_TIMEZONE, isDoneColumn, isTaskDone, planMove, quarterKey } from "@/domain/rules";
import type { Area, Board, BoardView, Role, Task } from "@/domain/types";
import type { BoardInput, BoardPatch, TaskCreate, TaskMove, TaskPatch, TaskQuery } from "@/domain/schemas";
import { getProfile, timezoneOf } from "./profile";
import { deleteTaskImages } from "../storage";

// ── Boards ───────────────────────────────────────────────────────────────────

async function accessibleBoards(caller: Caller): Promise<Board[]> {
  await getProfile(caller); // first-use setup
  const boards = await queryAll<Board>(col("boards").where("accessEmails", "array-contains", caller.email));
  return boards.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
}

async function boardFor(caller: Caller, boardId: string): Promise<{ board: Board; role: Role }> {
  const board = await getDoc<Board>("boards", boardId);
  const role = board ? boardRole(board, caller.email) : null;
  if (!board || !role) throw notFound("Board");
  return { board, role };
}

function toView(board: Board, role: Role, tasks: Task[]): BoardView {
  const byOrder = (a: Task, b: Task) => (a.order ?? 0) - (b.order ?? 0);
  return {
    ...board,
    role,
    columns: board.columns.map((c, i) => ({
      ...c,
      // Tasks whose column no longer exists show in the first column.
      tasks: tasks.filter((t) => t.columnId === c.id || (i === 0 && !board.columns.some((x) => x.id === t.columnId))).sort(byOrder),
    })),
  };
}

export async function listBoards(caller: Caller, opts: { withTasks?: boolean } = {}): Promise<BoardView[]> {
  const boards = await accessibleBoards(caller);
  const tasks = opts.withTasks === false ? [] : await queryIn<Task>("tasks", "boardId", boards.map((b) => b.id));
  return boards.map((b) => toView(b, boardRole(b, caller.email)!, tasks.filter((t) => t.boardId === b.id)));
}

export async function getBoard(caller: Caller, boardId: string): Promise<BoardView> {
  const { board, role } = await boardFor(caller, boardId);
  const tasks = await queryAll<Task>(col("tasks").where("boardId", "==", boardId));
  return toView(board, role, tasks);
}

export async function createBoard(caller: Caller, input: z.infer<typeof BoardInput>): Promise<BoardView> {
  requireScope(caller, "write");
  const now = nowIso();
  const id = newId("board");
  const owners = input.owners.filter((e) => e !== caller.email);
  const members = input.members.filter((e) => e !== caller.email && !owners.includes(e));
  const board: Board = clean({
    id,
    name: input.name,
    description: input.description,
    area: input.area,
    quarter: input.quarter === null ? null : input.quarter || quarterKey(dayInZone(new Date(), await timezoneOf(caller).catch(() => DEFAULT_TIMEZONE))),
    columns: input.columns.map((c) => ({ id: c.id || newId("col"), name: c.name })),
    ownerUid: caller.uid,
    ownerId: caller.email,
    owners,
    members,
    accessEmails: accessEmails(caller.email, owners, members),
    createdAt: now,
    updatedAt: now,
  });
  await col("boards").doc(id).set(board);
  return toView(board, "owner", []);
}

export async function updateBoard(caller: Caller, boardId: string, patch: z.infer<typeof BoardPatch>): Promise<BoardView> {
  requireScope(caller, "write");
  const { board, role } = await boardFor(caller, boardId);
  if (!canEditBoard(role)) throw forbidden("Only the board's owner or editors can change it.");
  const sharingChanged = patch.owners !== undefined || patch.members !== undefined;
  if (sharingChanged && !canShareBoard(role)) throw forbidden("You can't change who this board is shared with.");

  const next: Board = { ...board, updatedAt: nowIso() };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.area !== undefined) next.area = patch.area;
  if (patch.quarter !== undefined) next.quarter = patch.quarter;
  if (sharingChanged) {
    next.owners = (patch.owners ?? board.owners).filter((e) => e !== board.ownerId);
    next.members = (patch.members ?? board.members).filter((e) => e !== board.ownerId && !next.owners.includes(e));
    next.accessEmails = accessEmails(board.ownerId, next.owners, next.members);
  }

  const ops: Parameters<typeof commit>[0] = [];
  if (patch.columns) {
    next.columns = patch.columns.map((c) => ({ id: c.id || newId("col"), name: c.name }));
    const kept = new Map(next.columns.map((c) => [c.id, c.name]));
    const tasks = await queryAll<Task>(col("tasks").where("boardId", "==", boardId));
    for (const t of tasks) {
      if (!kept.has(t.columnId)) {
        // Removing a column removes its tasks (Daybreak behaviour).
        ops.push((b) => b.delete(col("tasks").doc(t.id)));
      } else if (kept.get(t.columnId) !== t.status) {
        ops.push((b) => b.update(col("tasks").doc(t.id), { status: kept.get(t.columnId) }));
      }
    }
  }
  ops.push((b) => b.set(col("boards").doc(boardId), clean(next)));
  await commit(ops);
  return getBoard(caller, boardId);
}

export async function deleteBoard(caller: Caller, boardId: string) {
  requireScope(caller, "write");
  const { role } = await boardFor(caller, boardId);
  if (!canDeleteBoard(role)) throw forbidden("Only the board's owner can delete it.");
  const tasks = await queryAll<Task>(col("tasks").where("boardId", "==", boardId));
  await commit([...tasks.map((t) => (b: FirebaseFirestore.WriteBatch) => b.delete(col("tasks").doc(t.id))), (b) => b.delete(col("boards").doc(boardId))]);
  await Promise.all(tasks.map((t) => deleteTaskImages(t.ownerUid, t.id)));
  return { deleted: true, tasksDeleted: tasks.length };
}

// ── Tasks ────────────────────────────────────────────────────────────────────

/** Pick a board for a new task: the given one, else your first editable board for the area. */
async function resolveBoard(caller: Caller, boardId: string | undefined, area: Area | undefined): Promise<Board> {
  if (boardId) {
    const { board, role } = await boardFor(caller, boardId);
    if (!canEditTasks(role)) throw forbidden("You can view this board but not add tasks to it.");
    return board;
  }
  const editable = (await accessibleBoards(caller)).filter((b) => canEditTasks(boardRole(b, caller.email)));
  const pick =
    editable.find((b) => b.ownerUid === caller.uid && b.area === (area || "personal") && b.name !== "Learning") ||
    editable.find((b) => b.area === (area || "personal")) ||
    editable[0];
  if (pick) return pick;
  const created = await createBoard(caller, { name: area === "work" ? "Work" : "Personal", area: area || "personal", columns: [{ name: "To Do" }, { name: "In Progress" }, { name: "Done" }], owners: [], members: [] });
  return { ...created, columns: created.columns.map(({ id, name }) => ({ id, name })) };
}

function resolveColumn(board: Board, columnId?: string, status?: string) {
  if (columnId) {
    const c = board.columns.find((x) => x.id === columnId);
    if (!c) throw badRequest(`Column ${columnId} isn't on board "${board.name}".`);
    return c;
  }
  if (status) {
    const c = board.columns.find((x) => x.name.toLowerCase() === status.toLowerCase());
    if (!c) throw badRequest(`No column called "${status}" on board "${board.name}". Columns: ${board.columns.map((x) => x.name).join(", ")}.`);
    return c;
  }
  return board.columns[0];
}

export async function listTasks(caller: Caller, query: z.infer<typeof TaskQuery>): Promise<(Task & { boardName: string })[]> {
  const boards = query.boardId ? [(await boardFor(caller, query.boardId)).board] : await accessibleBoards(caller);
  const names = new Map(boards.map((b) => [b.id, b.name]));
  let tasks = query.learningPathId
    ? (await queryAll<Task>(col("tasks").where("learningPathId", "==", query.learningPathId))).filter((t) => names.has(t.boardId))
    : await queryIn<Task>("tasks", "boardId", [...names.keys()]);

  if (query.area) tasks = tasks.filter((t) => (t.area || "personal") === query.area);
  if (query.kind) tasks = tasks.filter((t) => (t.kind || "task") === query.kind);
  if (query.state === "open") tasks = tasks.filter((t) => !isTaskDone(t));
  if (query.state === "done") tasks = tasks.filter((t) => isTaskDone(t));
  if (query.dueBefore) tasks = tasks.filter((t) => t.dueDate && t.dueDate.slice(0, 10) <= query.dueBefore!.slice(0, 10));
  if (query.dueAfter) tasks = tasks.filter((t) => t.dueDate && t.dueDate.slice(0, 10) >= query.dueAfter!.slice(0, 10));
  if (query.q) {
    const q = query.q.toLowerCase();
    tasks = tasks.filter((t) => [t.title, t.notes, t.description].some((s) => (s || "").toLowerCase().includes(q)));
  }
  tasks.sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || (a.createdAt || "").localeCompare(b.createdAt || ""));
  return tasks.slice(0, query.limit).map((t) => ({ ...t, boardName: names.get(t.boardId) || "" }));
}

async function taskFor(caller: Caller, taskId: string): Promise<{ task: Task; board: Board; role: Role }> {
  const task = await getDoc<Task>("tasks", taskId);
  if (!task) throw notFound("Task");
  const { board, role } = await boardFor(caller, task.boardId).catch(() => {
    throw notFound("Task");
  });
  return { task, board, role };
}

export async function getTask(caller: Caller, taskId: string): Promise<Task & { boardName: string; role: Role }> {
  const { task, board, role } = await taskFor(caller, taskId);
  return { ...task, boardName: board.name, role };
}

/** Keep related-task links on both sides. Skips tasks this caller cannot edit. */
async function mirrorRelated(caller: Caller, taskId: string, before: string[], after: string[]) {
  const prev = new Set(before);
  const next = new Set(after);
  const added = after.filter((id) => !prev.has(id));
  const removed = before.filter((id) => !next.has(id));
  for (const otherId of [...added, ...removed]) {
    try {
      const { task, role } = await taskFor(caller, otherId);
      if (!canEditTasks(role)) continue;
      const ids = new Set(task.relatedIds || []);
      if (added.includes(otherId)) ids.add(taskId);
      else ids.delete(taskId);
      await col("tasks").doc(otherId).update({ relatedIds: [...ids] });
    } catch {
      /* other task missing or not visible */
    }
  }
}

export async function createTask(caller: Caller, input: z.infer<typeof TaskCreate>): Promise<Task> {
  requireScope(caller, "write");
  const board = await resolveBoard(caller, input.boardId, input.area);
  const column = resolveColumn(board, input.columnId, input.status);
  const siblings = await col("tasks").where("boardId", "==", board.id).where("columnId", "==", column.id).count().get();
  const now = nowIso();
  const id = newId("task");
  const kind = input.kind || (input.learningPathId ? "learning" : "task");
  const { boardId: _b, columnId: _c, status: _s, ...fields } = input;
  const task: Task = clean({
    timeSpent: 0,
    ...fields,
    id,
    boardId: board.id,
    columnId: column.id,
    status: column.name,
    order: siblings.data().count,
    description: input.description || "",
    area: input.area || board.area || "personal",
    kind,
    type: kind === "trip" ? "trip" : "task",
    tags: input.tags || [],
    assignedTo: input.assignedTo || [],
    checklistItems: input.checklistItems || [],
    completedDate: isDoneColumn(board, column.id) ? now : null,
    source: caller.source,
    createdBy: caller.email,
    updatedBy: caller.email,
    ownerUid: board.ownerUid,
    images: [],
    createdAt: now,
    updatedAt: now,
  });
  await col("tasks").doc(id).set(task);
  if (task.relatedIds?.length) await mirrorRelated(caller, id, [], task.relatedIds);
  return task;
}

export async function updateTask(caller: Caller, taskId: string, patch: z.infer<typeof TaskPatch>): Promise<Task> {
  requireScope(caller, "write");
  const { task, board, role } = await taskFor(caller, taskId);
  if (!canEditTasks(role)) throw forbidden("You can view this task but not change it.");
  const { columnId, status, relatedIds, ...fields } = patch;
  const now = nowIso();
  const next: Task = { ...task, ...fields, ownerUid: task.ownerUid || board.ownerUid, images: task.images || [], updatedAt: now, updatedBy: caller.email } as Task;
  if (relatedIds) {
    const kept: string[] = [];
    for (const otherId of relatedIds) {
      if (otherId === taskId) continue;
      try {
        const other = await taskFor(caller, otherId);
        if (canEditTasks(other.role)) kept.push(otherId);
      } catch {
        /* drop ids the caller cannot edit */
      }
    }
    next.relatedIds = [...new Set(kept)];
  }
  if (fields.kind) next.type = fields.kind === "trip" ? "trip" : "task";

  if (columnId || status) {
    const column = resolveColumn(board, columnId, status);
    if (column.id !== task.columnId) {
      const count = await col("tasks").where("boardId", "==", board.id).where("columnId", "==", column.id).count().get();
      next.columnId = column.id;
      next.status = column.name;
      next.order = count.data().count;
      next.completedDate = isDoneColumn(board, column.id) ? task.completedDate || now : null;
    }
  }
  await col("tasks").doc(taskId).set(clean(next));
  if (relatedIds) await mirrorRelated(caller, taskId, task.relatedIds || [], next.relatedIds || []);
  return next;
}

export async function moveTask(caller: Caller, taskId: string, input: z.infer<typeof TaskMove>): Promise<Task> {
  requireScope(caller, "write");
  const { task, board, role } = await taskFor(caller, taskId);
  if (!canEditTasks(role)) throw forbidden("You can view this task but not move it.");
  const column = resolveColumn(board, input.columnId);
  const all = await queryAll<Task>(col("tasks").where("boardId", "==", board.id));
  const now = nowIso();
  const changed = planMove(all, taskId, column.id, input.position);
  await commit(
    changed.map((t) => (b) => {
      if (t.id === taskId) {
        b.update(col("tasks").doc(t.id), {
          columnId: column.id,
          status: column.name,
          order: t.order,
          updatedAt: now,
          updatedBy: caller.email,
          completedDate: isDoneColumn(board, column.id) ? task.completedDate || now : null,
        });
      } else {
        b.update(col("tasks").doc(t.id), { order: t.order, columnId: t.columnId });
      }
    })
  );
  return (await getDoc<Task>("tasks", taskId))!;
}

/** Move to the board's last column (the "done" column). */
export async function completeTask(caller: Caller, taskId: string): Promise<Task> {
  const { board } = await taskFor(caller, taskId);
  const last = board.columns[board.columns.length - 1];
  return updateTask(caller, taskId, { columnId: last.id });
}

export async function deleteTask(caller: Caller, taskId: string) {
  requireScope(caller, "write");
  const { task, role } = await taskFor(caller, taskId);
  if (!canEditTasks(role)) throw forbidden("You can view this task but not delete it.");
  await col("tasks").doc(taskId).delete();
  await deleteTaskImages(task.ownerUid, taskId);
  return { deleted: true };
}

/** Add tracked minutes to a task (timer, focus). Silently ignores tasks you can't edit. */
export async function addTimeToTask(caller: Caller, taskId: string, minutes: number) {
  if (!taskId || minutes <= 0) return;
  try {
    const { role } = await taskFor(caller, taskId);
    if (canEditTasks(role)) await col("tasks").doc(taskId).update({ timeSpent: FieldValue.increment(minutes) });
  } catch {
    /* task gone or not accessible */
  }
}
