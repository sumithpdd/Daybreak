#!/usr/bin/env node
/**
 * After migrate-to-sumithprojects.mjs: add today's real work, note why the
 * imported sample tasks are still open, and start one habit.
 * Safe to re-run. Does not change Daybreak.
 *
 *   node data-migration/add-current-work.mjs --email you@x.com --target-key <sumithprojects key.json>
 */
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const email = String(arg("email", "")).toLowerCase();
const targetKey = arg("target-key");
if (!email || !targetKey) {
  console.error("Usage: --email <you@x.com> --target-key <sumithprojects key.json>");
  process.exit(1);
}

const creds = JSON.parse(readFileSync(targetKey, "utf8"));
const app = initializeApp({ credential: cert(creds), projectId: creds.project_id }, "current-work");
const db = getFirestore(app);
const uid = typeof arg("uid") === "string" ? arg("uid") : (await getAuth(app).getUserByEmail(email)).uid;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const now = new Date().toISOString();
const hub = (col) => db.collection(`apps/hub/${col}`);

const SAMPLE = "Imported sample from Daybreak. The due date has passed and it was never finished. Mark it done if it is not real work.";

const boardId = "board-work";
const columns = [
  { id: "col-work-todo", name: "To Do" },
  { id: "col-work-doing", name: "In Progress" },
  { id: "col-work-done", name: "Done" },
];

const existingBoards = await hub("boards").where("ownerUid", "==", uid).get();
const work = existingBoards.docs.find((d) => (d.data().name || "").toLowerCase() === "work");
const useId = work?.id || boardId;
const useColumns = work?.data().columns?.length ? work.data().columns : columns;
if (!work) {
  await hub("boards").doc(boardId).set({
    id: boardId,
    name: "Work",
    area: "work",
    columns,
    ownerUid: uid,
    ownerId: email,
    owners: [],
    members: [],
    accessEmails: [email],
    createdAt: now,
    updatedAt: now,
  });
  console.log("Created Work board");
} else {
  console.log("Using existing Work board", work.id);
}

const todo = useColumns[0].id;
const doing = useColumns[1]?.id || useColumns[0].id;

const check = (id, text) => ({ id, text, completed: false, createdAt: now, updatedAt: now });

const tasks = [
  {
    id: "task-current-devfest",
    title: "Work on the GDG London DevFest site",
    notes: "Today's focus. Do the site work for GDG London DevFest, then check it in the browser.",
    priority: "urgent",
    columnId: doing,
    status: useColumns.find((c) => c.id === doing)?.name || "In Progress",
    order: 0,
    checklistItems: [
      check("devfest-1", "Open the DevFest site and note what is still unfinished"),
      check("devfest-2", "Make the change"),
      check("devfest-3", "Check it in the browser"),
    ],
    relatedIds: [],
  },
  {
    id: "task-current-iwoot-assets",
    title: "Finish the Iwoot asset upload",
    notes: "Upload the remaining product images. The app takes them through the storage upload API and the MCP attach_product_images tool. Do not upload the same file twice.",
    priority: "high",
    columnId: todo,
    status: useColumns[0].name,
    order: 0,
    checklistItems: [
      check("assets-1", "Upload the remaining product images"),
      check("assets-2", "Confirm each product shows the new image"),
    ],
    relatedIds: ["task-current-iwoot-invoices"],
  },
  {
    id: "task-current-iwoot-invoices",
    title: "Finish the Iwoot invoice upload",
    notes: "Invoices are still in Dropbox and not in the app. Upload each file once and attach it to the right product. The document library and Dropbox import are still open in the asset plan.",
    priority: "high",
    columnId: todo,
    status: useColumns[0].name,
    order: 1,
    checklistItems: [
      check("invoices-1", "Collect the invoice files"),
      check("invoices-2", "Upload each invoice once"),
      check("invoices-3", "Attach it to the right product"),
    ],
    relatedIds: ["task-current-iwoot-assets"],
  },
];

for (const t of tasks) {
  const ref = hub("tasks").doc(t.id);
  const prev = await ref.get();
  const createdAt = prev.exists ? prev.data().createdAt || now : now;
  await ref.set({
    ...t,
    boardId: useId,
    description: t.notes,
    area: "work",
    kind: "task",
    type: "task",
    tags: ["81e9EivXs0ts6NJHkQk2"],
    assignedTo: [],
    dueDate: today,
    completedDate: null,
    timeSpent: prev.exists ? prev.data().timeSpent || 0 : 0,
    source: "import",
    createdBy: email,
    updatedBy: email,
    createdAt,
    updatedAt: now,
  });
  console.log(prev.exists ? "Updated" : "Added", t.title);
}

const imported = await hub("tasks").where("source", "==", "import").get();
let noted = 0;
for (const d of imported.docs) {
  if (d.id.startsWith("task-current-")) continue;
  const data = d.data();
  if (data.stallNote) continue;
  await d.ref.set({ ...data, stallNote: SAMPLE, updatedAt: now }, { merge: true });
  noted++;
}
console.log(`Sample tasks noted: ${noted}`);

const userRef = hub("users").doc(uid);
const user = await userRef.get();
const priorities = [
  { id: "p-devfest", text: "Work on the GDG London DevFest site", done: false },
  { id: "p-iwoot-assets", text: "Finish the Iwoot asset upload", done: false },
  { id: "p-iwoot-invoices", text: "Finish the Iwoot invoice upload", done: false },
];
const current = user.exists ? user.data().priorities || [] : [];
if (!current.length) {
  await userRef.set({ priorities, updatedAt: now }, { merge: true });
  console.log("Set morning priorities");
} else {
  console.log("Left existing priorities", current.length);
}

const habitId = "habit-finish-priority";
const habitRef = hub("habits").doc(habitId);
if (!(await habitRef.get()).exists) {
  await habitRef.set({
    id: habitId,
    ownerUid: uid,
    name: "Finish today's priority",
    icon: "✅",
    color: "#22c55e",
    frequency: "daily",
    target: 1,
    area: "work",
    archived: false,
    order: 0,
    createdAt: now,
    updatedAt: now,
  });
  console.log("Added habit: Finish today's priority");
} else {
  console.log("Habit already exists");
}

console.log("Today:", today);
process.exit(0);
