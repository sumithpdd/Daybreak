/**
 * End-to-end tests of the REST API, sharing rules, tokens and MCP server
 * against an in-memory Firestore. No credentials needed.
 * Run: npm run test:api
 */
process.env.HUB_ALLOWED_EMAILS = "me@example.com,friend@example.com,viewer@example.com";

import { test } from "node:test";
import assert from "node:assert/strict";
import * as rest from "@/app/api/v1/[...path]/route";
import * as mcpRoute from "@/app/api/mcp/route";
import * as cronRoute from "@/app/api/cron/digest/route";
import { digestIsDue, pickDigestTasks } from "@/domain/rules";

const BASE = "http://localhost:3000";
const ME = "fake:uid-me:me@example.com:1";
const FRIEND = "fake:uid-friend:friend@example.com:1";
const VIEWER = "fake:uid-viewer:viewer@example.com:1";
const STRANGER = "fake:uid-x:stranger@example.com:1";

type Res = { status: number; body: { ok: boolean; data?: any; error?: string } };

async function call(method: string, path: string, token?: string, body?: unknown): Promise<Res> {
  const [p, qs] = path.split("?");
  const req = new Request(`${BASE}/api/v1${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  void qs;
  const handler = (rest as unknown as Record<string, (r: Request, c: unknown) => Promise<Response>>)[method];
  const res = await handler(req, { params: Promise.resolve({ path: p.split("/").filter(Boolean) }) });
  return { status: res.status, body: await res.json() };
}
const get = (path: string, token = ME) => call("GET", path, token);
const post = (path: string, body: unknown = {}, token = ME) => call("POST", path, token, body);
const patch = (path: string, body: unknown, token = ME) => call("PATCH", path, token, body);
const del = (path: string, token = ME) => call("DELETE", path, token);

let rpc = 0;
async function mcp(token: string, method: string, params?: unknown) {
  const res = await mcpRoute.POST(
    new Request(`${BASE}/api/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method, params: params ?? {} }),
    })
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
async function tool(token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcp(token, "tools/call", { name, arguments: args });
  const result = r.body?.result;
  const text: string = result?.content?.[0]?.text ?? JSON.stringify(r.body);
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { isError: !!result?.isError, data };
}

test("auth: missing, unknown and unverified callers are refused", async () => {
  assert.equal((await call("GET", "/me")).status, 401);
  assert.equal((await get("/me", STRANGER)).status, 403);
  assert.equal((await get("/me", "fake:uid-me:me@example.com:0")).status, 403);
  assert.equal((await get("/nope")).status, 404);
});

let work: any, personal: any;

test("first use creates a profile and Work and Personal boards", async () => {
  const me = await get("/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.data.email, "me@example.com");
  const boards = (await get("/boards")).body.data;
  assert.deepEqual(boards.map((b: any) => b.name).sort(), ["Personal", "Work"]);
  work = boards.find((b: any) => b.name === "Work");
  personal = boards.find((b: any) => b.name === "Personal");
  assert.equal(work.area, "work");
  assert.equal(work.role, "owner");
  assert.equal(work.columns.length, 3);
});

let taskId: string;

test("tasks: area picks the board, kind defaults, filters work", async () => {
  const t = await post("/tasks", { title: "Send Aggreko deck", area: "work", dueDate: "2026-12-11" });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  assert.equal(t.body.data.boardId, work.id);
  assert.equal(t.body.data.ownerUid, "uid-me");
  assert.equal(t.body.data.kind, "task");
  assert.equal(t.body.data.status, "To Do");
  taskId = t.body.data.id;

  const l = await post("/tasks", { title: "Read Next.js 16 docs", kind: "learning" });
  assert.equal(l.body.data.boardId, personal.id);
  assert.equal(l.body.data.area, "personal");

  const onlyWork = (await get("/tasks?area=work")).body.data;
  assert.equal(onlyWork.length, 1);
  const learningOnly = (await get("/tasks?kind=learning")).body.data;
  assert.equal(learningOnly.length, 1);

  const bad = await post("/tasks", { title: "", area: "space" });
  assert.equal(bad.status, 400);
});

test("tasks: move, complete and patch by status", async () => {
  const done = await post(`/tasks/${taskId}/complete`);
  assert.equal(done.body.data.status, "Done");
  assert.ok(done.body.data.completedDate);
  assert.equal((await get("/tasks?area=work")).body.data.length, 0, "done tasks hidden by default");
  assert.equal((await get("/tasks?area=work&state=all")).body.data.length, 1);

  const back = await patch(`/tasks/${taskId}`, { status: "In Progress", priority: "high" });
  assert.equal(back.body.data.status, "In Progress");
  assert.equal(back.body.data.completedDate, null);
  assert.equal(back.body.data.priority, "high");

  const todo = work.columns[0].id;
  const moved = await post(`/tasks/${taskId}/move`, { columnId: todo, position: 0 });
  assert.equal(moved.body.data.columnId, todo);
  assert.equal(moved.body.data.order, 0);
});

test("boards: renaming keeps columns and tasks (patch has no defaults)", async () => {
  const r = await patch(`/boards/${work.id}`, { name: "Work (SE)" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.name, "Work (SE)");
  assert.equal(r.body.data.columns.length, 3);
  assert.equal(r.body.data.columns[0].tasks.length, 1);
  assert.deepEqual(r.body.data.owners, []);
});

test("sharing: editors can add tasks, viewers can only read, strangers see nothing", async () => {
  const shared = await patch(`/boards/${work.id}`, { owners: ["friend@example.com"], members: ["viewer@example.com"] });
  assert.equal(shared.status, 200);

  const friendBoards = (await get("/boards", FRIEND)).body.data;
  const sharedForFriend = friendBoards.find((b: any) => b.id === work.id);
  assert.equal(sharedForFriend.role, "editor");
  const ft = await post("/tasks", { title: "Friend's task", boardId: work.id }, FRIEND);
  assert.equal(ft.status, 201);
  assert.equal(ft.body.data.createdBy, "friend@example.com");

  const vb = (await get("/boards", VIEWER)).body.data.find((b: any) => b.id === work.id);
  assert.equal(vb.role, "viewer");
  assert.equal((await post("/tasks", { title: "nope", boardId: work.id }, VIEWER)).status, 403);
  assert.equal((await patch(`/tasks/${taskId}`, { title: "hack" }, VIEWER)).status, 403);
  assert.equal((await get(`/tasks/${taskId}`, VIEWER)).status, 200);

  assert.equal((await del(`/boards/${work.id}`, FRIEND)).status, 403, "only the owner deletes");
  assert.equal((await get(`/boards/${personal.id}`, FRIEND)).status, 404, "unshared boards are invisible");
  assert.equal((await get(`/tasks/${taskId}`, "fake:uid-v2:viewer@example.com:1")).status, 200);

  const unshare = await patch(`/boards/${work.id}`, { members: [] });
  assert.equal(unshare.status, 200);
  assert.equal((await get(`/tasks/${taskId}`, VIEWER)).status, 404);
});

let pathId: string;

test("learning paths: Learning board, steps, progress", async () => {
  const p = await post("/learning-paths", { title: "SitecoreAI certification", goal: "Pass by March", area: "work" });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  pathId = p.body.data.id;
  const boards = (await get("/boards?withTasks=false")).body.data;
  assert.ok(boards.some((b: any) => b.name === "Learning" && b.id === p.body.data.boardId));

  const s1 = await post(`/learning-paths/${pathId}/steps`, { title: "Module 1" });
  await post(`/learning-paths/${pathId}/steps`, { title: "Module 2" });
  assert.equal(s1.body.data.kind, "learning");
  assert.equal(s1.body.data.area, "work");
  await post(`/tasks/${s1.body.data.id}/complete`);
  await post(`/learning-paths/${pathId}/resources`, { title: "Docs", url: "https://doc.sitecore.com" });

  const full = (await get(`/learning-paths/${pathId}`)).body.data;
  assert.deepEqual(full.steps.map((s: any) => s.title), ["Module 1", "Module 2"]);
  assert.deepEqual(full.progress, { done: 1, total: 3, percent: 33, stepsDone: 1, stepsTotal: 2, resourcesDone: 0, resourcesTotal: 1 });

  const renamed = await patch(`/learning-paths/${pathId}`, { title: "SitecoreAI cert" });
  assert.equal(renamed.body.data.resources.length, 1, "patch keeps resources");

  const staged = await post(`/learning-paths/${pathId}/steps`, { title: "Closeout", stage: "December closeout", notes: "still open" });
  assert.equal(staged.status, 201, JSON.stringify(staged.body));
  assert.equal(staged.body.data.stage, "December closeout");
  const again = (await get(`/learning-paths/${pathId}`)).body.data;
  assert.deepEqual(again.steps.map((s: { title: string }) => s.title), ["Module 1", "Module 2", "Closeout"]);
  assert.equal(again.steps[0].stage, undefined);
  assert.equal(again.steps[2].stage, "December closeout");
  assert.equal((await del(`/tasks/${staged.body.data.id}`)).status, 200);
});

test("time: timer start/stop, one running at a time, minutes added to task", async () => {
  const a = await post("/timer/start", { activityName: "Deep work", taskId });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(a.body.data.end, null);
  assert.match(a.body.data.day, /^\d{4}-\d{2}-\d{2}$/);
  const b = await post("/timer/start", { activityName: "Meetings" });
  assert.equal((await get("/timer")).body.data.id, b.body.data.id, "starting a new timer stops the old one");
  const stopped = await post("/timer/stop", { note: "standup" });
  assert.equal(stopped.body.data.stopped.length, 1);
  assert.equal((await get("/timer")).body.data, null);
  const acts = (await get("/activities")).body.data.map((x: any) => x.name).sort();
  assert.deepEqual(acts, ["Deep work", "Meetings"]);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const start = `${today}T15:00:00.000Z`;
  const end = `${today}T16:00:00.000Z`;
  const manual = await post("/time-entries", { start, end, taskId, note: "Deck polish" });
  assert.equal(manual.status, 201, JSON.stringify(manual.body));
  assert.equal(manual.body.data.durationMin, 60);
  const t = (await get(`/tasks/${taskId}`)).body.data;
  assert.ok(t.timeSpent >= 60);
});

test("habits: check-in by name, streak, logs", async () => {
  const h = await post("/habits", { name: "Walk" });
  assert.equal(h.status, 201);
  const c = await post("/habits/check-in", { name: "walk" });
  assert.equal(c.body.data.count, 1);
  assert.equal(c.body.data.streak, 1);
  const renamed = await patch(`/habits/${h.body.data.id}`, { name: "Walk 8k" });
  assert.equal(renamed.body.data.frequency, "daily", "patch keeps frequency");
  assert.equal(renamed.body.data.target, 1);
});

test("overview and daily log", async () => {
  const o = (await get("/overview")).body.data;
  assert.equal(o.openTasks.work, 3, "my task + friend task on the shared board + open work learning step");
  assert.equal(o.openTasks.learning, 2);
  assert.equal(o.habitsToday[0].done, true);
  assert.equal(o.learningPaths[0].percent, 33);
  await post("/days/notes", { text: "Good demo prep" });
  const day = (await get(`/days/${o.date}`)).body.data;
  assert.equal(day.notes, "Good demo prep");
  assert.ok(day.trackedMin >= 60);
});

let writeToken: string, readToken: string;

test("tokens: minted on the site, used by tools, read-only can't write", async () => {
  const w = await post("/tokens", { label: "claude", scopes: ["read", "write"] });
  assert.equal(w.status, 201);
  writeToken = w.body.data.token;
  assert.match(writeToken, /^hubmcp_/);
  readToken = (await post("/tokens", { label: "ro", scopes: ["read"] })).body.data.token;

  assert.equal((await get("/overview", readToken)).status, 200);
  assert.equal((await post("/tasks", { title: "x" }, readToken)).status, 403);
  const viaApi = await post("/tasks", { title: "From ChatGPT", area: "personal" }, writeToken);
  assert.equal(viaApi.status, 201);
  assert.equal(viaApi.body.data.source, "api");
  assert.equal((await post("/tokens", { label: "x" }, writeToken)).status, 403, "tokens can't mint tokens");

  const list = (await get("/tokens")).body.data;
  assert.equal(list.length, 2);
  await del(`/tokens/${list.find((t: any) => t.label === "ro").id}`);
  assert.equal((await get("/overview", readToken)).status, 401);
});

test("MCP: tools list, create task, learning path, read-only scope", async () => {
  const init = await mcp(writeToken, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(init.status, 200, JSON.stringify(init.body));
  const tools = (await mcp(writeToken, "tools/list")).body.result.tools.map((t: any) => t.name);
  for (const n of ["hub_overview", "list_tasks", "review_tasks", "create_task", "create_learning_path", "start_timer", "check_in_habit"]) assert.ok(tools.includes(n), n);

  const created = await tool(writeToken, "create_task", { title: "Book Lisbon flights", area: "personal", kind: "trip", dueDate: "2027-01-10" });
  assert.equal(created.isError, false, JSON.stringify(created.data));
  assert.equal(created.data.kind, "trip");
  const stored = (await get(`/tasks/${created.data.id}`)).body.data;
  assert.equal(stored.source, "mcp");

  const lp = await tool(writeToken, "create_learning_path", { title: "Rust basics", steps: ["Install", "The book ch1"], resources: [{ title: "Book", url: "https://doc.rust-lang.org/book/" }] });
  assert.equal(lp.isError, false, JSON.stringify(lp.data));
  assert.equal(lp.data.steps.length, 2);
  assert.equal(lp.data.steps[0].done, false);
  assert.equal(lp.data.steps[0].pathOrder, 0);

  const added = await tool(writeToken, "add_learning_step", { learningPathId: lp.data.id, title: "Ownership", stage: "Foundations", notes: "still open" });
  assert.equal(added.isError, false, JSON.stringify(added.data));
  assert.equal(added.data.stage, "Foundations");
  assert.equal(added.data.done, false);

  const renamed = await tool(writeToken, "update_learning_path", { learningPathId: lp.data.id, goal: "Read the book" });
  assert.equal(renamed.isError, false, JSON.stringify(renamed.data));
  assert.equal(renamed.data.goal, "Read the book");
  assert.equal(renamed.data.steps.length, 3);

  const okrList = await tool(writeToken, "list_okrs", {});
  assert.equal(okrList.isError, false, JSON.stringify(okrList.data));
  assert.ok(Array.isArray(okrList.data));

  const del1 = await tool(writeToken, "delete_task", { taskId: created.data.id });
  assert.equal(del1.isError, true, "delete needs confirm: true");

  const ro = (await post("/tokens", { label: "ro2", scopes: ["read"] })).body.data.token;
  const denied = await tool(ro, "create_task", { title: "nope" });
  assert.equal(denied.isError, true);
  assert.equal((await mcp(STRANGER, "tools/list")).status, 403);
});


test("review: duplicates, related tasks and why a task is open", async () => {
  const { buildTaskReview, habitAdvice } = await import("@/domain/rules");
  const today = "2026-12-05";
  const built = buildTaskReview(
    [
      { id: "a", title: "Send the deck", status: "To Do", boardId: "b", area: "work", kind: "task", dueDate: "2026-11-01", tags: [], checklistItems: [], timeSpent: 0, createdAt: "2026-10-01", updatedAt: "2026-10-01", relatedIds: ["b"], stallNote: "Waiting on James." },
      { id: "b", title: "Send the deck", status: "Done", boardId: "b", area: "work", kind: "task", dueDate: null, completedDate: "2026-11-02", tags: [], checklistItems: [], timeSpent: 0, createdAt: "2026-10-01", updatedAt: "2026-11-02" },
      { id: "c", title: "Book Copenhagen flights", status: "To Do", boardId: "b", area: "personal", kind: "trip", dueDate: today, tags: [], checklistItems: [], timeSpent: 0, createdAt: today, updatedAt: today },
    ],
    today
  );
  assert.equal(built.duplicates.length, 1);
  assert.equal(built.dueToday.length, 1);
  assert.equal(built.dueToday[0].id, "c");
  const stalled = built.stalled.find((t) => t.id === "a");
  assert.ok(stalled, "open duplicate is stalled");
  assert.ok(stalled.reasons.some((r) => r.includes("Waiting on James")));
  assert.ok(stalled.reasons.some((r) => r.startsWith("Overdue")));
  assert.ok(stalled.related.some((r) => r.id === "b" && r.why === "linked"));
  const habit = habitAdvice({ frequency: "daily", target: 1 }, new Map([["2026-12-03", 1], ["2026-12-04", 0]]), today);
  assert.match(habit.advice, /Missed yesterday/);

  const first = await post("/tasks", { title: "Same review title", boardId: work.id, dueDate: "2020-01-01" });
  const second = await post("/tasks", { title: "Same review title", boardId: work.id, relatedIds: [first.body.data.id], stallNote: "Copy of the first." });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  const linked = (await get(`/tasks/${first.body.data.id}`)).body.data;
  assert.ok(linked.relatedIds.includes(second.body.data.id), "link is stored on both tasks");
  const review = await get("/review");
  assert.equal(review.status, 200);
  assert.ok(review.body.data.duplicates.some((g) => g.key === "same review title"));
  assert.ok(review.body.data.stalled.some((t) => t.id === second.body.data.id && t.reasons.some((r) => r.includes("Copy of the first"))));
});

test("goals are measured by linked tasks, boards have a quarter, tags can have an icon", async () => {
  const { quarterKey, goalProgress, isStaleForBoard } = await import("@/domain/rules");
  assert.equal(quarterKey("2026-12-05"), "2026-Q4");
  assert.equal(isStaleForBoard({ dueDate: "2026-06-15" }, "2026-12-06"), true);
  assert.equal(isStaleForBoard({ dueDate: "2026-12-05" }, "2026-12-06"), false);
  assert.equal(isStaleForBoard({}, "2026-12-06"), false);
  assert.equal(goalProgress([{ status: "Done", completedDate: "2026-12-01" }, { status: "To Do" }]).percent, 50);

  const board = await post("/boards", { name: "Q4 delivery", area: "work", quarter: "2026-Q4" });
  assert.equal(board.status, 201, JSON.stringify(board.body));
  assert.equal(board.body.data.quarter, "2026-Q4");

  const tag = await post("/tags", { name: "DevFest", color: "#7c3aed", icon: "🚀" });
  assert.equal(tag.status, 201, JSON.stringify(tag.body));
  assert.equal(tag.body.data.icon, "🚀");

  const goal = await post("/goals", { title: "Ship the DevFest site", kind: "outcome", area: "work", quarter: "2026-Q4", icon: "🎯" });
  assert.equal(goal.status, 201, JSON.stringify(goal.body));
  const task = await post("/tasks", { title: "Update the homepage", boardId: board.body.data.id, goalId: goal.body.data.id });
  const event = await post("/tasks", {
    title: "Conference day",
    boardId: board.body.data.id,
    kind: "event",
    checklistItems: [
      { id: "s1", text: "Opening talk", completed: false, role: "session", day: "2026-12-10", start: "09:00", end: "10:00" },
      { id: "l1", text: "Write down one takeaway", completed: false, role: "learning" },
    ],
  });
  assert.equal(event.status, 201, JSON.stringify(event.body));
  assert.equal(event.body.data.kind, "event");
  assert.equal(event.body.data.checklistItems[0].completed, false);
  const marked = await patch(`/tasks/${event.body.data.id}`, {
    checklistItems: event.body.data.checklistItems.map((item: { id: string }) => item.id === "s1" ? { ...event.body.data.checklistItems[0], completed: true } : item),
  });
  assert.equal(marked.body.data.checklistItems.find((item: { id: string }) => item.id === "s1").completed, true);
  assert.equal(marked.body.data.checklistItems.find((item: { id: string }) => item.id === "l1").completed, false);
  assert.equal(task.status, 201, JSON.stringify(task.body));
  assert.equal(task.body.data.goalId, goal.body.data.id);
  const found = (await get("/goals")).body.data.find((g: any) => g.id === goal.body.data.id);
  assert.equal(found.progress.total, 1);
  assert.equal(found.progress.percent, 0);
  await post(`/tasks/${task.body.data.id}/complete`);
  const after = (await get("/goals")).body.data.find((g: any) => g.id === goal.body.data.id);
  assert.equal(after.progress.percent, 100);
  assert.equal(after.progress.done, 1);
});

test("digest settings save, timing is local, and send waits for email setup", async () => {
  const saved = await patch("/me", {
    timezone: "Europe/London",
    digest: {
      enabled: true,
      frequency: "weekdays",
      hour: 7,
      sections: { today: true, overdue: true, thisWeek: true, habits: false },
    },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.data.digest.frequency, "weekdays");
  assert.equal(saved.body.data.digest.sections.habits, false);
  assert.equal((await get("/digest")).body.data.emailConfigured, false);
  assert.equal((await post("/digest/send", {})).status, 503);

  const monday = new Date("2026-12-07T07:00:00Z");
  const tuesday = new Date("2026-12-08T07:00:00Z");
  const saturday = new Date("2026-12-12T07:00:00Z");
  const base = { enabled: true, hour: 7, timezone: "Europe/London", lastSentOn: null as string | null };
  assert.equal(digestIsDue({ ...base, frequency: "weekdays", now: monday }), true);
  assert.equal(digestIsDue({ ...base, frequency: "weekdays", now: monday, lastSentOn: "2026-12-07" }), false);
  assert.equal(digestIsDue({ ...base, frequency: "weekdays", now: saturday }), false);
  assert.equal(digestIsDue({ ...base, frequency: "weekly", now: monday }), true);
  assert.equal(digestIsDue({ ...base, frequency: "weekly", now: tuesday }), false);
  assert.equal(digestIsDue({ ...base, frequency: "daily", hour: 9, now: monday, matchHour: false }), true);

  const picked = pickDigestTasks([
    { id: "a", title: "Overdue", dueDate: "2026-12-01", status: "To Do", priority: "high", checklistItems: [{ text: "Call", completed: false }] },
    { id: "b", title: "Today", dueDate: "2026-12-08", status: "To Do" },
    { id: "c", title: "Later", dueDate: "2026-12-11", status: "To Do" },
    { id: "d", title: "Done", dueDate: "2026-12-08", status: "Done", completedDate: "2026-12-08" },
  ], "2026-12-08", { today: true, overdue: true, thisWeek: true });
  assert.deepEqual(picked.map((t) => t.id), ["a", "b", "c"]);
  assert.equal(picked[0].checklistLeft[0], "Call");

  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal((await cronRoute.GET(new Request(`${BASE}/api/cron/digest`))).status, 401);
  process.env.CRON_SECRET = "test-secret";
  assert.equal((await cronRoute.GET(new Request(`${BASE}/api/cron/digest`, { headers: { Authorization: "Bearer no" } }))).status, 401);
  const ok = await cronRoute.GET(new Request(`${BASE}/api/cron/digest`, { headers: { Authorization: "Bearer test-secret" } }));
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.data.reason, "email not configured");
  assert.equal(body.data.sent, 0);
  if (prev === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = prev;
});

test("OpenAPI spec for ChatGPT", async () => {
  const prevHub = process.env.HUB_PUBLIC_URL;
  const prevPublic = process.env.NEXT_PUBLIC_HUB_PUBLIC_URL;
  delete process.env.HUB_PUBLIC_URL;
  delete process.env.NEXT_PUBLIC_HUB_PUBLIC_URL;
  const req = new Request(`${BASE}/api/v1/openapi.json?profile=gpt`);
  const res = await rest.GET(req, { params: Promise.resolve({ path: ["openapi.json"] }) });
  if (prevHub === undefined) delete process.env.HUB_PUBLIC_URL;
  else process.env.HUB_PUBLIC_URL = prevHub;
  if (prevPublic === undefined) delete process.env.NEXT_PUBLIC_HUB_PUBLIC_URL;
  else process.env.NEXT_PUBLIC_HUB_PUBLIC_URL = prevPublic;
  const spec = await res.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers[0].url, `${BASE}/api/v1`);
  const ops = Object.values(spec.paths).flatMap((p: any) => Object.values(p)) as any[];
  assert.ok(ops.length >= 10 && ops.length <= 30, `gpt profile has ${ops.length} operations`);
  assert.ok(ops.some((o) => o.operationId === "createTask"));
  assert.ok(ops.some((o) => o.operationId === "listOKRs"));
  assert.ok(ops.some((o) => o.operationId === "updateLearningPath"));
  assert.ok(ops.some((o) => o.operationId === "listLearningPaths"));
  const ids = ops.map((o) => o.operationId);
  assert.equal(new Set(ids).size, ids.length, "operationIds unique");
});

test("anonymous OpenAPI calls are rate limited", async () => {
  let sawOk = false;
  let limited = false;
  for (let i = 0; i < 80; i++) {
    const res = await rest.GET(new Request(`${BASE}/api/v1/openapi.json`), {
      params: Promise.resolve({ path: ["openapi.json"] }),
    });
    if (res.status === 200) sawOk = true;
    if (res.status === 429) {
      limited = true;
      assert.ok(res.headers.get("retry-after"));
      break;
    }
  }
  assert.equal(sawOk, true);
  assert.equal(limited, true);
});
