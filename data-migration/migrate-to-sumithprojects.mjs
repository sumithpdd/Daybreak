#!/usr/bin/env node
/**
 * Copy one person's Daybreak data (Firebase project daybreak-da1a1) into
 * Daybreak Hub in sumithprojects: apps/hub/<collection>.
 *
 * Read-only on the source. Dry run by default; add --write to copy.
 * Re-running is safe (same document ids, set()).
 *
 * Run it BEFORE you first sign in to the hub, so the hub doesn't also create
 * empty Work and Personal boards for you. (Your uid already exists in
 * sumithprojects because Invoice Creator uses the same Google sign-in.)
 *
 *   boards (+ sharing)        -> apps/hub/boards     area guessed from the name (work/personal)
 *   board.columns[].tasks[]   -> apps/hub/tasks      one doc per task, area from board, kind from type
 *   okrs, trips               -> apps/hub/okrs, apps/hub/trips
 *   tags, categories          -> apps/hub/tags, apps/hub/categories (owned by you)
 *   users (profile, priorities) -> apps/hub/users/{uid}
 *
 * Usage (PowerShell):
 *   node data-migration/migrate-to-sumithprojects.mjs `
 *     --email you@example.com `
 *     --source-key "C:\keys\daybreak-da1a1-firebase-adminsdk.json" `
 *     --target-key "C:\keys\sumithprojects-firebase-serviceaccounts.json" `
 *     [--work-boards "Work,Sitecore,Clients"] [--write]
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
const sourceKey = arg("source-key");
const targetKey = arg("target-key");
const write = arg("write", false) === true;
const workWords = String(arg("work-boards", "work,sitecore,client,okr,demo,sales")).toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
if (!email || !sourceKey || !targetKey) {
  console.error("Usage: --email <you@x.com> --source-key <daybreak key.json> --target-key <sumithprojects key.json> [--uid <uid>] [--work-boards a,b] [--write]");
  process.exit(1);
}

const load = (p) => JSON.parse(readFileSync(p, "utf8"));
const sourceCreds = load(sourceKey);
const targetCreds = load(targetKey);
const src = getFirestore(initializeApp({ credential: cert(sourceCreds), projectId: sourceCreds.project_id }, "source"));
const target = initializeApp({ credential: cert(targetCreds), projectId: targetCreds.project_id }, "target");
const dst = getFirestore(target);
if (targetCreds.project_id !== "sumithprojects") console.warn(`! Target project is ${targetCreds.project_id}, not sumithprojects.`);

const uid = typeof arg("uid") === "string" ? arg("uid") : (await getAuth(target).getUserByEmail(email)).uid;
console.log(`Source: ${sourceCreds.project_id}  Target: ${targetCreds.project_id}/apps/hub (uid ${uid})  Mode: ${write ? "WRITE" : "dry run"}\n`);

const clean = (v) => {
  if (Array.isArray(v)) return v.map(clean).filter((x) => x !== undefined);
  if (v && typeof v === "object" && !(v instanceof Date) && typeof v.toDate !== "function") {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, clean(x)]));
  }
  return typeof v?.toDate === "function" ? v.toDate().toISOString() : v;
};
const now = new Date().toISOString();
const writes = [];
const put = (col, id, data) => writes.push({ path: `apps/hub/${col}/${id}`, data: clean(data) });
const lower = (list) => [...new Set((list || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))];

// Boards owned by or shared with this email.
const boardsRef = src.collection("boards");
const snaps = await Promise.all([
  boardsRef.where("ownerId", "==", email).get(),
  boardsRef.where("owners", "array-contains", email).get(),
  boardsRef.where("members", "array-contains", email).get(),
]);
const boards = new Map();
for (const s of snaps) for (const d of s.docs) boards.set(d.id, d.data());

const seen = new Set();
let taskCount = 0;
const areaCounts = { work: 0, personal: 0 };
for (const [boardId, b] of boards) {
  const area = workWords.some((w) => (b.name || "").toLowerCase().includes(w)) ? "work" : "personal";
  const ownerId = String(b.ownerId || email).toLowerCase();
  const owners = lower(b.owners).filter((e) => e !== ownerId);
  const members = lower(b.members).filter((e) => e !== ownerId && !owners.includes(e));
  const columns = (b.columns || []).map((c) => ({ id: c.id, name: c.name }));
  put("boards", boardId, {
    name: b.name,
    description: b.description,
    area,
    columns,
    ownerUid: ownerId === email ? uid : `legacy:${ownerId}`,
    ownerId,
    owners,
    members,
    accessEmails: lower([ownerId, ...owners, ...members]),
    createdAt: b.createdAt || now,
    updatedAt: b.updatedAt || now,
  });
  const last = columns[columns.length - 1]?.id;
  for (const c of b.columns || []) {
    (c.tasks || []).forEach((t, i) => {
      let id = t.id || `task-${boardId}-${c.id}-${i}`;
      if (seen.has(id)) id = `${id}-${boardId}`;
      seen.add(id);
      const kind = t.type === "trip" ? "trip" : "task";
      put("tasks", id, {
        ...t,
        id,
        boardId,
        columnId: c.id,
        status: c.name,
        order: i,
        description: t.description || "",
        area,
        kind,
        type: kind,
        tags: t.tags || [],
        assignedTo: t.assignedTo || [],
        checklistItems: t.checklistItems || [],
        timeSpent: t.timeSpent ?? 0,
        completedDate: t.completedDate || (c.id === last ? t.updatedAt || now : null),
        source: "import",
        createdBy: t.createdBy || email,
        updatedBy: t.updatedBy || email,
        createdAt: t.createdAt || now,
        updatedAt: t.updatedAt || now,
      });
      taskCount++;
      areaCounts[area]++;
    });
  }
}

for (const col of ["okrs", "trips"]) {
  const snap = await src.collection(col).where("ownerId", "==", email).get();
  snap.docs.forEach((d) => put(col, d.id, { ...d.data(), ownerUid: uid, ownerId: email }));
  console.log(`${col}: ${snap.size}`);
}
for (const col of ["tags", "categories"]) {
  const snap = await src.collection(col).get();
  snap.docs.forEach((d) => put(col, d.id, { ...d.data(), ownerUid: uid, createdAt: d.data().createdAt || now, updatedAt: now }));
  console.log(`${col}: ${snap.size}`);
}

const userSnap = await src.collection("users").where("email", "==", email).get();
let profile = {};
let priorities = [];
for (const d of userSnap.docs) {
  const { priorities: p, ...rest } = d.data();
  profile = { ...profile, ...rest };
  if (Array.isArray(p) && p.length) priorities = p;
}
put("users", uid, { ...profile, id: uid, email, name: profile.name || email.split("@")[0], timezone: "Europe/London", priorities, createdAt: profile.createdAt || now, updatedAt: now });

console.log(`boards: ${boards.size}\ntasks: ${taskCount} (work ${areaCounts.work}, personal ${areaCounts.personal})\npriorities: ${priorities.length}`);
console.log(`\nBoards and the area they'll get:`);
for (const [id, b] of boards) console.log(`  ${workWords.some((w) => (b.name || "").toLowerCase().includes(w)) ? "work    " : "personal"}  ${b.name}  (${id})`);
console.log(`\nTotal documents: ${writes.length}`);

if (!write) {
  console.log("\nDry run only. Change areas with --work-boards, then re-run with --write.");
  process.exit(0);
}
for (let i = 0; i < writes.length; i += 400) {
  const batch = dst.batch();
  writes.slice(i, i + 400).forEach((w) => batch.set(dst.doc(w.path), w.data));
  await batch.commit();
  console.log(`Wrote ${Math.min(i + 400, writes.length)}/${writes.length}`);
}
console.log("Done. Daybreak (source) was not changed.");
process.exit(0);
