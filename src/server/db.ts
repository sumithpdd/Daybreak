/**
 * Firestore access for the hub (Admin SDK, server only).
 *
 * All hub data lives under apps/hub/<collection>/<id> in the shared
 * `sumithprojects` project. Clients never read these paths directly: the
 * shared rules deny everything outside users/{uid}, so only the API can.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import type { CollectionReference, DocumentData, Query, WriteBatch } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase-admin";

export type HubCollection =
  | "users"
  | "boards"
  | "tasks"
  | "learningPaths"
  | "okrs"
  | "goals"
  | "tags"
  | "categories"
  | "trips"
  | "activities"
  | "timeEntries"
  | "focusSessions"
  | "habits"
  | "habitLogs"
  | "dailyLogs"
  | "accessTokens";

export function col(name: HubCollection): CollectionReference<DocumentData> {
  return adminDb().collection("apps").doc("hub").collection(name);
}

export const nowIso = () => new Date().toISOString();

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${randomBytes(5).toString("hex")}`;
}

/** Firestore rejects undefined; strip it recursively (keeps null). */
export function clean<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clean).filter((x) => x !== undefined) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).map(([k, x]) => [k, clean(x)])
    ) as T;
  }
  return v;
}

export async function getDoc<T>(name: HubCollection, id: string): Promise<T | null> {
  const snap = await col(name).doc(id).get();
  return snap.exists ? ({ ...snap.data(), id: snap.id } as T) : null;
}

export async function queryAll<T>(q: Query<DocumentData>): Promise<T[]> {
  const snap = await q.get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
}

/** Run `field in values` queries in chunks of 30 (Firestore's limit). */
export async function queryIn<T>(name: HubCollection, field: string, values: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += 30) {
    out.push(...(await queryAll<T>(col(name).where(field, "in", values.slice(i, i + 30)))));
  }
  return out;
}

/** Apply many writes in batches of 400. */
export async function commit(ops: Array<(b: WriteBatch) => void>): Promise<void> {
  const db = adminDb();
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach((op) => op(batch));
    await batch.commit();
  }
}
