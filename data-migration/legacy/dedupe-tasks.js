/**
 * Remove duplicate task entries (same id appearing more than once) from a
 * user's boards. The copy with the most recent updatedAt is kept.
 *
 * Usage:
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
 *   node data-migration/dedupe-tasks.js <user-email>
 */

const admin = require("firebase-admin");
const path = require("path");

const cred = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!cred) {
  console.error("❌ GOOGLE_APPLICATION_CREDENTIALS not set");
  process.exit(1);
}
const userEmail = process.argv[2];
if (!userEmail) {
  console.error("❌ Usage: node data-migration/dedupe-tasks.js <user-email>");
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(require(path.resolve(cred))) });
const db = admin.firestore();

(async () => {
  const snap = await db.collection("boards").where("ownerId", "==", userEmail).get();
  let totalRemoved = 0;

  for (const boardDoc of snap.docs) {
    const board = boardDoc.data();
    const columns = board.columns || [];

    // Find the best (latest updatedAt) entry per id across the whole board.
    const best = new Map(); // id -> task object to keep
    for (const col of columns) {
      for (const t of col.tasks || []) {
        const cur = best.get(t.id);
        if (!cur || (t.updatedAt || "") > (cur.updatedAt || "")) best.set(t.id, t);
      }
    }

    const kept = new Set();
    let removed = 0;
    for (const col of columns) {
      const next = [];
      for (const t of col.tasks || []) {
        if (best.get(t.id) === t && !kept.has(t.id)) {
          kept.add(t.id);
          next.push(t);
        } else {
          removed += 1;
        }
      }
      col.tasks = next.map((t, i) => ({ ...t, order: i }));
    }

    if (removed > 0) {
      await boardDoc.ref.update({ columns, updatedAt: new Date().toISOString() });
      console.log(`  ✅ "${board.name}": removed ${removed} duplicate task entries`);
      totalRemoved += removed;
    } else {
      console.log(`  • "${board.name}": no duplicates`);
    }
  }

  console.log(`\n✨ Done. Removed ${totalRemoved} duplicate task entries.`);
  process.exit(0);
})().catch((e) => {
  console.error("❌ Error:", e);
  process.exit(1);
});
