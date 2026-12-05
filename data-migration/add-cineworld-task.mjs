#!/usr/bin/env node
/**
 * Add the Cineworld cancellation task and the spending goal.
 * Safe to re-run. Does not change Daybreak.
 *
 *   node data-migration/add-cineworld-task.mjs --email you@x.com --target-key <sumithprojects key.json>
 */
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return "";
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "";
}

const email = arg("email").toLowerCase();
const targetKey = arg("target-key");
if (!email || !targetKey) {
  console.error("Usage: --email <you@x.com> --target-key <sumithprojects key.json>");
  process.exit(1);
}

const creds = JSON.parse(readFileSync(targetKey, "utf8"));
const app = initializeApp({ credential: cert(creds), projectId: creds.project_id }, "cineworld");
const db = getFirestore(app);
const uid = (await getAuth(app).getUserByEmail(email)).uid;
const now = new Date().toISOString();
const hub = (name) => db.collection(`apps/hub/${name}`);

const boards = await hub("boards").where("ownerUid", "==", uid).get();
const board = boards.docs.find((d) => (d.data().area || "personal") === "personal") || boards.docs[0];
if (!board) {
  console.error("No board to put the task on.");
  process.exit(1);
}
const columns = board.data().columns || [];
const todo = columns[0];
if (!todo) {
  console.error("Board has no columns.");
  process.exit(1);
}

const goalId = "goal-spending";
const taskId = "task-cineworld-cancel";
const reason = "Cancel today and aim to restart after returning from Copenhagen on 10 January 2027, unless the promotional offer expires sooner and it can be secured without overlapping memberships. That reduces December expenses, avoids paying for cinema access while travelling, and can secure a cheaper annual subscription.";

const steps = [
  "Reply to Cineworld with formal cancellation notice",
  "Receive written cancellation confirmation",
  "Confirm £22.99 payment on 25 December will not be taken",
  "Check 25% HotUKDeals voucher eligibility and expiry",
  "Compare discount with company employee benefits portal",
  "Purchase the cheapest eligible Group 4 annual membership after cancellation",
];

await hub("goals").doc(goalId).set({
  id: goalId,
  ownerUid: uid,
  title: "Optimise and consolidate spending",
  description: reason,
  kind: "outcome",
  area: "personal",
  quarter: "2026-Q4",
  icon: "💰",
  status: "active",
  createdAt: now,
  updatedAt: now,
}, { merge: true });

await hub("tasks").doc(taskId).set({
  id: taskId,
  boardId: board.id,
  columnId: todo.id,
  status: todo.name,
  order: 0,
  title: "Cancel the Cineworld subscription",
  description: "Cineworld subscription optimisation. " + reason,
  notes: reason,
  area: "personal",
  kind: "task",
  type: "task",
  priority: "high",
  tags: [],
  assignedTo: [],
  dueDate: "2026-12-05",
  completedDate: null,
  timeSpent: 0,
  checklistItems: steps.map((text, i) => ({
    id: `cineworld-${i + 1}`,
    text,
    completed: false,
    createdAt: now,
    updatedAt: now,
  })),
  goalId,
  source: "import",
  createdBy: email,
  updatedBy: email,
  createdAt: now,
  updatedAt: now,
}, { merge: true });

console.log(`Goal: Optimise and consolidate spending`);
console.log(`Task: Cancel the Cineworld subscription`);
console.log(`Board: ${board.data().name} / ${todo.name}`);
console.log(`Checklist: 0/${steps.length}`);
console.log(`Goal progress: 0 of 1 tasks`);
process.exit(0);
