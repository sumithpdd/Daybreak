/** All REST endpoints under /api/v1. Thin: validate, call a service, return data. */
import "server-only";
import { z } from "zod";
import * as S from "@/domain/schemas";
import { ep, type Endpoint } from "./registry";
import { listTokens, mintToken, revokeToken } from "../auth";
import { getProfile, updateProfile } from "../services/profile";
import * as boards from "../services/boards";
import * as learning from "../services/learning";
import { activities, categories, habits, okrs, tags, trips } from "../services/catalog";
import * as time from "../services/time";
import * as daily from "../services/daily";
import { quickAdd, suggestFields, summariseDay } from "../services/ai";
import { digestStatus, previewDigest, sendDigest } from "../services/digest";
import * as goals from "../services/goals";
import * as images from "../services/images";
import { earlyConfigured, syncEarly } from "../services/early";
import { chat } from "../ai/chat";

const Day = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

/** Standard CRUD for an owner-scoped collection. */
function crud(
  tag: string,
  path: string,
  svc: { list: Function; get: Function; create: Function; update: Function; remove: Function },
  create: z.ZodTypeAny,
  patch: z.ZodTypeAny,
  gpt: { list?: boolean; listSummary?: string } = {}
): Endpoint[] {
  const name = tag.replace(/s$/, "");
  return [
    ep({ id: `list${tag}`, method: "GET", path, scope: "read", tag, gpt: gpt.list, summary: gpt.listSummary || `List ${tag.toLowerCase()}`, handler: ({ caller }) => svc.list(caller) }),
    ep({ id: `create${name}`, method: "POST", path, scope: "write", tag, summary: `Create a ${name.toLowerCase()}`, body: create, status: 201, handler: ({ caller, body }) => svc.create(caller, body) }),
    ep({ id: `get${name}`, method: "GET", path: `${path}/{id}`, scope: "read", tag, summary: `Get a ${name.toLowerCase()}`, handler: ({ caller, params }) => svc.get(caller, params.id) }),
    ep({ id: `update${name}`, method: "PATCH", path: `${path}/{id}`, scope: "write", tag, summary: `Update a ${name.toLowerCase()}`, body: patch, handler: ({ caller, params, body }) => svc.update(caller, params.id, body) }),
    ep({ id: `delete${name}`, method: "DELETE", path: `${path}/{id}`, scope: "write", tag, summary: `Delete a ${name.toLowerCase()}`, handler: ({ caller, params }) => svc.remove(caller, params.id) }),
  ];
}

export const endpoints: Endpoint[] = [
  // ── Me ──
  ep({ id: "getMe", method: "GET", path: "/me", scope: "read", tag: "Me", summary: "Your profile, settings and priorities", handler: ({ caller }) => getProfile(caller) }),
  ep({ id: "updateMe", method: "PATCH", path: "/me", scope: "write", tag: "Me", summary: "Update profile, time zone or morning priorities", body: S.ProfilePatch, handler: ({ caller, body }) => updateProfile(caller, body) }),
  ep({ id: "getOverview", method: "GET", path: "/overview", scope: "read", tag: "Me", gpt: true, summary: "Today at a glance: open tasks by area, due today, overdue, running timer, habits, learning paths", handler: ({ caller }) => daily.overview(caller) }),
  ep({ id: "getReview", method: "GET", path: "/review", scope: "read", tag: "Me", gpt: true, summary: "Why open tasks are unfinished, duplicate titles, related tasks, and how habits are going", handler: ({ caller }) => daily.taskReview(caller) }),
  ep({ id: "getDigest", method: "GET", path: "/digest", scope: "read", tag: "Me", summary: "Whether the morning email is configured, and the saved schedule", handler: ({ caller }) => digestStatus(caller) }),
  ep({ id: "previewDigest", method: "POST", path: "/digest/preview", scope: "read", tag: "Me", summary: "Ask Gemini for today's digest. Nothing is sent.", handler: ({ caller }) => previewDigest(caller) }),
  ep({ id: "sendDigest", method: "POST", path: "/digest/send", scope: "write", tag: "Me", summary: "Write today's digest with Gemini and email it now", handler: ({ caller }) => sendDigest(caller) }),

  // ── Boards ──
  ep({ id: "listBoards", method: "GET", path: "/boards", scope: "read", tag: "Boards", gpt: true, summary: "Boards you own or that are shared with you, with columns and tasks", query: z.object({ withTasks: z.enum(["true", "false"]).default("true") }), handler: ({ caller, query }) => boards.listBoards(caller, { withTasks: query.withTasks !== "false" }) }),
  ep({ id: "createBoard", method: "POST", path: "/boards", scope: "write", tag: "Boards", summary: "Create a board (optionally shared by email)", body: S.BoardInput, status: 201, handler: ({ caller, body }) => boards.createBoard(caller, body) }),
  ep({ id: "getBoard", method: "GET", path: "/boards/{id}", scope: "read", tag: "Boards", summary: "A board with its columns and tasks", handler: ({ caller, params }) => boards.getBoard(caller, params.id) }),
  ep({ id: "updateBoard", method: "PATCH", path: "/boards/{id}", scope: "write", tag: "Boards", summary: "Rename, change columns or sharing (owners = editors, members = viewers). Removing a column deletes its tasks.", body: S.BoardPatch, handler: ({ caller, params, body }) => boards.updateBoard(caller, params.id, body) }),
  ep({ id: "deleteBoard", method: "DELETE", path: "/boards/{id}", scope: "write", tag: "Boards", summary: "Delete a board and its tasks (owner only)", handler: ({ caller, params }) => boards.deleteBoard(caller, params.id) }),

  // ── Goals ──
  ep({ id: "listGoals", method: "GET", path: "/goals", scope: "read", tag: "Goals", gpt: true, summary: "Goals with progress. A goal is achieved when every linked task is done. One task is enough if it is the only one.", handler: ({ caller }) => goals.listGoals(caller) }),
  ep({ id: "createGoal", method: "POST", path: "/goals", scope: "write", tag: "Goals", gpt: true, summary: "Create a goal (outcome or learning). Link tasks with goalId.", body: S.GoalInput, status: 201, handler: ({ caller, body }) => goals.createGoal(caller, body) }),
  ep({ id: "getGoal", method: "GET", path: "/goals/{id}", scope: "read", tag: "Goals", summary: "One goal, its progress, and the tasks that count toward it", handler: ({ caller, params }) => goals.getGoal(caller, params.id) }),
  ep({ id: "updateGoal", method: "PATCH", path: "/goals/{id}", scope: "write", tag: "Goals", gpt: true, summary: "Update a goal. Set status to done when progress is 100%.", body: S.GoalPatch, handler: ({ caller, params, body }) => goals.updateGoal(caller, params.id, body) }),
  ep({ id: "deleteGoal", method: "DELETE", path: "/goals/{id}", scope: "write", tag: "Goals", summary: "Delete a goal. Tasks stay, without the link.", handler: ({ caller, params }) => goals.deleteGoal(caller, params.id) }),
  ep({ id: "suggestFields", method: "POST", path: "/ai/suggest", scope: "read", tag: "AI", summary: "Ask Gemini for a title, description, and icon. Nothing is saved.", body: S.SuggestInput, handler: ({ caller, body }) => suggestFields(caller, body) }),

  // ── Tasks ──
  ep({ id: "listTasks", method: "GET", path: "/tasks", scope: "read", tag: "Tasks", gpt: true, summary: "Find tasks by area, kind, board, state, due date or text", query: S.TaskQuery, handler: ({ caller, query }) => boards.listTasks(caller, query) }),
  ep({ id: "createTask", method: "POST", path: "/tasks", scope: "write", tag: "Tasks", gpt: true, summary: "Create a task. Set area (work/personal) and kind (task/learning/trip); board defaults by area.", body: S.TaskCreate, status: 201, handler: ({ caller, body }) => boards.createTask(caller, body) }),
  ep({ id: "quickAddTask", method: "POST", path: "/tasks/quick-add", scope: "write", tag: "Tasks", gpt: true, summary: "Turn a plain-language note into a task with Gemini (create=true to save it)", body: S.QuickAddInput, handler: ({ caller, body }) => quickAdd(caller, body.text, body.create) }),
  ep({ id: "getTask", method: "GET", path: "/tasks/{id}", scope: "read", tag: "Tasks", gpt: true, summary: "Get one task", handler: ({ caller, params }) => boards.getTask(caller, params.id) }),
  ep({ id: "updateTask", method: "PATCH", path: "/tasks/{id}", scope: "write", tag: "Tasks", gpt: true, summary: "Update a task (fields, or move with columnId/status)", body: S.TaskPatch, handler: ({ caller, params, body }) => boards.updateTask(caller, params.id, body) }),
  ep({ id: "moveTask", method: "POST", path: "/tasks/{id}/move", scope: "write", tag: "Tasks", summary: "Move a task to a column and position (drag and drop)", body: S.TaskMove, handler: ({ caller, params, body }) => boards.moveTask(caller, params.id, body) }),
  ep({ id: "completeTask", method: "POST", path: "/tasks/{id}/complete", scope: "write", tag: "Tasks", gpt: true, summary: "Mark a task done (moves it to the board's last column)", handler: ({ caller, params }) => boards.completeTask(caller, params.id) }),
  ep({ id: "deleteTask", method: "DELETE", path: "/tasks/{id}", scope: "write", tag: "Tasks", summary: "Delete a task", handler: ({ caller, params }) => boards.deleteTask(caller, params.id) }),
  ep({ id: "addTaskImage", method: "POST", path: "/tasks/{id}/images", scope: "write", tag: "Tasks", summary: "Attach an image. Stored at daybreak_tasks/{ownerUid}/{taskId}/{imageId}.", body: S.TaskImageUpload, status: 201, handler: ({ caller, params, body }) => images.addTaskImage(caller, params.id, body) }),
  ep({ id: "getTaskImage", method: "GET", path: "/tasks/{id}/images/{imageId}", scope: "read", tag: "Tasks", summary: "A short-lived link to a task image", handler: ({ caller, params }) => images.taskImageUrl(caller, params.id, params.imageId) }),
  ep({ id: "deleteTaskImage", method: "DELETE", path: "/tasks/{id}/images/{imageId}", scope: "write", tag: "Tasks", summary: "Remove a task image", handler: ({ caller, params }) => images.removeTaskImage(caller, params.id, params.imageId) }),

  // ── Learning paths ──
  ep({ id: "listLearningPaths", method: "GET", path: "/learning-paths", scope: "read", tag: "Learning", gpt: true, summary: "Learning paths with the goal sentence, target date, resources, and ordered steps (stage, notes, due date, goalId, okrId)", handler: ({ caller }) => learning.listPaths(caller) }),
  ep({ id: "createLearningPath", method: "POST", path: "/learning-paths", scope: "write", tag: "Learning", gpt: true, summary: "Create a learning path", body: S.LearningPathInput, status: 201, handler: ({ caller, body }) => learning.createPath(caller, body) }),
  ep({ id: "getLearningPath", method: "GET", path: "/learning-paths/{id}", scope: "read", tag: "Learning", summary: "A learning path with ordered steps", handler: ({ caller, params }) => learning.getPath(caller, params.id) }),
  ep({ id: "updateLearningPath", method: "PATCH", path: "/learning-paths/{id}", scope: "write", tag: "Learning", gpt: true, summary: "Update a learning path: goal sentence, description, target date, status, or resources. Steps are tasks; change those with updateTask.", body: S.LearningPathPatch.extend({ sharedWith: z.array(z.email()).optional() }), handler: ({ caller, params, body }) => learning.updatePath(caller, params.id, body) }),
  ep({ id: "deleteLearningPath", method: "DELETE", path: "/learning-paths/{id}", scope: "write", tag: "Learning", summary: "Delete a path (its steps stay as learning tasks)", handler: ({ caller, params }) => learning.deletePath(caller, params.id) }),
  ep({ id: "addLearningStep", method: "POST", path: "/learning-paths/{id}/steps", scope: "write", tag: "Learning", gpt: true, summary: "Add a step (a learning task) to a path", body: S.LearningStepInput, status: 201, handler: ({ caller, params, body }) => learning.addStep(caller, params.id, body) }),
  ep({ id: "addLearningResource", method: "POST", path: "/learning-paths/{id}/resources", scope: "write", tag: "Learning", summary: "Add a resource link to a path", body: z.object({ title: z.string().min(1).max(300), url: z.url().optional() }), status: 201, handler: ({ caller, params, body }) => learning.addResource(caller, params.id, body) }),

  // ── OKRs, tags, categories, trips ──
  ...crud("OKRs", "/okrs", okrs, S.OkrInput, S.OkrPatch, { list: true, listSummary: "OKRs you already have: objective, status, and key result text. Link a task's okrId only when this text matches. Do not invent OKRs." }),
  ...crud("Tags", "/tags", tags, S.TagInput, S.TagPatch),
  ...crud("Categories", "/categories", categories, S.CategoryInput, S.CategoryPatch),
  ...crud("Trips", "/trips", trips, S.TripInput, S.TripPatch),

  // ── Time ──
  ...crud("Activities", "/activities", activities, S.ActivityInput, S.ActivityPatch),
  ep({ id: "listTimeEntries", method: "GET", path: "/time-entries", scope: "read", tag: "Time", summary: "Time entries between two days (inclusive, max 120 days)", query: S.TimeRangeQuery, handler: ({ caller, query }) => time.listEntries(caller, query.from, query.to) }),
  ep({ id: "createTimeEntry", method: "POST", path: "/time-entries", scope: "write", tag: "Time", gpt: true, summary: "Log time after the fact", body: S.TimeEntryInput, status: 201, handler: ({ caller, body }) => time.createEntry(caller, body) }),
  ep({ id: "updateTimeEntry", method: "PATCH", path: "/time-entries/{id}", scope: "write", tag: "Time", summary: "Edit a time entry", body: S.TimeEntryPatch, handler: ({ caller, params, body }) => time.updateEntry(caller, params.id, body) }),
  ep({ id: "deleteTimeEntry", method: "DELETE", path: "/time-entries/{id}", scope: "write", tag: "Time", summary: "Delete a time entry", handler: ({ caller, params }) => time.deleteEntry(caller, params.id) }),
  ep({ id: "getTimer", method: "GET", path: "/timer", scope: "read", tag: "Time", summary: "The running timer, if any", handler: ({ caller }) => time.runningEntry(caller) }),
  ep({ id: "startTimer", method: "POST", path: "/timer/start", scope: "write", tag: "Time", gpt: true, summary: "Start tracking (stops any running timer). Activity by id or name.", body: S.TimerStart, handler: ({ caller, body }) => time.startTimer(caller, body) }),
  ep({ id: "stopTimer", method: "POST", path: "/timer/stop", scope: "write", tag: "Time", gpt: true, summary: "Stop the running timer", body: z.object({ note: z.string().max(1000).optional() }), handler: ({ caller, body }) => time.stopTimer(caller, body.note) }),
  ep({ id: "logFocusSession", method: "POST", path: "/focus-sessions", scope: "write", tag: "Time", summary: "Record a finished focus (Pomodoro) block", body: S.FocusSessionInput, status: 201, handler: ({ caller, body }) => time.logFocus(caller, body) }),
  ep({ id: "earlyStatus", method: "GET", path: "/integrations/early", scope: "read", tag: "Time", summary: "Whether EARLY (Timeular) sync is configured", handler: async () => ({ configured: earlyConfigured() }) }),
  ep({ id: "earlySync", method: "POST", path: "/integrations/early/sync", scope: "write", tag: "Time", summary: "Import EARLY (Timeular) entries for a date range", body: S.TimeRangeQuery, handler: ({ caller, body }) => syncEarly(caller, body.from, body.to) }),

  // ── Habits ──
  ...crud("Habits", "/habits", habits, S.HabitInput, S.HabitPatch),
  ep({ id: "listHabitLogs", method: "GET", path: "/habit-logs", scope: "read", tag: "Habits", summary: "Habit check-ins between two days", query: S.TimeRangeQuery, handler: ({ caller, query }) => daily.listHabitLogs(caller, query.from, query.to) }),
  ep({ id: "setHabitCount", method: "PUT", path: "/habits/{id}/log", scope: "write", tag: "Habits", summary: "Set a habit's count for a day (0 clears it)", body: S.HabitCount, handler: ({ caller, params, body }) => daily.setHabitCount(caller, params.id, body.date, body.count) }),
  ep({ id: "checkInHabit", method: "POST", path: "/habits/check-in", scope: "write", tag: "Habits", gpt: true, summary: "Check in a habit by name or id (adds 1 for today unless count/date given)", body: z.object({ habitId: z.string().optional(), name: z.string().optional(), date: z.string().optional(), count: z.number().int().min(0).optional() }), handler: ({ caller, body }) => daily.checkInHabit(caller, body) }),

  // ── Daily log ──
  ep({ id: "getDay", method: "GET", path: "/days/{date}", scope: "read", tag: "Daily log", gpt: true, summary: "Everything on a day: completed tasks, time by activity, habits, notes and summary", handler: ({ caller, params }) => daily.dayFacts(caller, params.date) }),
  ep({ id: "saveDailyLog", method: "PUT", path: "/days/{date}/log", scope: "write", tag: "Daily log", summary: "Save a day's notes and mood", body: S.DailyLogInput, handler: ({ caller, params, body }) => daily.saveDailyLog(caller, params.date, body) }),
  ep({ id: "addDailyNote", method: "POST", path: "/days/notes", scope: "write", tag: "Daily log", gpt: true, summary: "Append a note to a day's log (today by default)", body: z.object({ text: z.string().min(1).max(5000) }).extend(Day.shape), handler: ({ caller, body }) => daily.appendDailyNote(caller, body.text, body.date) }),
  ep({ id: "summariseDay", method: "POST", path: "/days/summary", scope: "write", tag: "Daily log", summary: "Write the day's summary with Gemini and save it", body: Day, handler: ({ caller, body }) => summariseDay(caller, body.date) }),

  // ── Chat ──
  ep({ id: "chat", method: "POST", path: "/chat", scope: "read", tag: "Chat", summary: "Chat with the hub assistant (Gemini with hub tools). Write actions need a write scope.", body: S.ChatInput, handler: ({ caller, body }) => chat(caller, body.messages) }),

  // ── Access tokens (signed-in browser only) ──
  ep({ id: "listTokens", method: "GET", path: "/tokens", scope: "read", tag: "Tokens", summary: "Your MCP/API tokens", handler: ({ caller }) => listTokens(caller) }),
  ep({ id: "createToken", method: "POST", path: "/tokens", scope: "write", tag: "Tokens", summary: "Create a token (shown once)", body: S.TokenCreate, status: 201, handler: ({ caller, body }) => mintToken(caller, body.label, body.scopes, body.ttlDays) }),
  ep({ id: "revokeToken", method: "DELETE", path: "/tokens/{id}", scope: "write", tag: "Tokens", summary: "Revoke a token", handler: ({ caller, params }) => revokeToken(caller, params.id) }),
];
