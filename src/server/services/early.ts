/**
 * Import from EARLY (formerly Timeular), public API v4 (https://developers.early.app).
 * Env: EARLY_API_KEY, EARLY_API_SECRET. Idempotent: ids are early-<id>.
 */
import "server-only";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { col, commit, nowIso } from "../db";
import { HubError } from "../errors";
import { dayInZone, minutesBetween } from "@/domain/rules";
import { getProfile, timezoneOf } from "./profile";

const BASE = "https://api.early.app/api/v4";

type EarlyActivity = { id: string | number; name: string; color?: string };
type EarlyTag = { key?: string; label?: string };
type EarlyEntry = {
  id: string | number;
  activity?: EarlyActivity;
  activityId?: string | number;
  duration?: { startedAt: string; stoppedAt: string };
  note?: { text?: string | null; tags?: EarlyTag[]; mentions?: EarlyTag[] };
};

export const earlyConfigured = () => Boolean(process.env.EARLY_API_KEY && process.env.EARLY_API_SECRET);

const toIso = (ts: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`).toISOString();

async function earlyFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) throw new HubError(`EARLY ${path} failed (${res.status})`, 502);
  return (await res.json()) as T;
}

export async function syncEarly(caller: Caller, from: string, to: string) {
  requireScope(caller, "write");
  if (!earlyConfigured()) throw new HubError("EARLY isn't set up: add EARLY_API_KEY and EARLY_API_SECRET.", 503);
  const { token } = await earlyFetch<{ token: string }>("/developer/sign-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey: process.env.EARLY_API_KEY, apiSecret: process.env.EARLY_API_SECRET }),
  });
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  const [acts, entries] = await Promise.all([
    earlyFetch<{ activities?: EarlyActivity[] }>("/activities", auth),
    earlyFetch<{ timeEntries?: EarlyEntry[] }>(`/time-entries/${from}T00:00:00.000/${to}T23:59:59.999`, auth),
  ]);

  const tz = await timezoneOf(caller);
  const now = nowIso();
  const all = new Map<string, EarlyActivity>();
  for (const a of acts.activities || []) all.set(String(a.id), a);
  for (const e of entries.timeEntries || []) if (e.activity) all.set(String(e.activity.id), e.activity);

  const ops: Parameters<typeof commit>[0] = [];
  let order = 100;
  for (const a of all.values()) {
    ops.push((b) =>
      b.set(col("activities").doc(`early-${caller.uid}-${a.id}`), { ownerUid: caller.uid, name: a.name, color: a.color || "#64748b", earlyId: String(a.id), archived: false, order: order++, createdAt: now, updatedAt: now }, { merge: true })
    );
  }
  let imported = 0;
  for (const e of entries.timeEntries || []) {
    if (!e.duration?.startedAt || !e.duration?.stoppedAt) continue;
    const start = toIso(e.duration.startedAt);
    const end = toIso(e.duration.stoppedAt);
    const aid = String(e.activity?.id ?? e.activityId ?? "");
    ops.push((b) =>
      b.set(
        col("timeEntries").doc(`early-${caller.uid}-${e.id}`),
        {
          ownerUid: caller.uid,
          activityId: aid ? `early-${caller.uid}-${aid}` : null,
          note: e.note?.text || "",
          tags: [...(e.note?.tags || []), ...(e.note?.mentions || [])].map((t) => t.label || t.key || "").filter(Boolean),
          start,
          end,
          durationMin: minutesBetween(start, end),
          day: dayInZone(start, tz),
          source: "early",
          earlyId: String(e.id),
          createdAt: now,
          updatedAt: now,
        },
        { merge: true }
      )
    );
    imported++;
  }
  await getProfile(caller);
  ops.push((b) => b.set(col("users").doc(caller.uid), { integrations: { early: { lastSyncAt: now, lastImported: imported } } }, { merge: true }));
  await commit(ops);
  return { activities: all.size, timeEntries: imported };
}
