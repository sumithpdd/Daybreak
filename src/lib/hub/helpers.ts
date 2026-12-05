"use client";

// Small client helpers for the hub pages.

import { useEffect, useState } from "react";
import type { IBoard, ITask } from "@/redux/services/apiSlice";
import { addDays, isTaskDone as isDone, weekOf } from "@/domain/rules";

export type FlatTask = ITask & { boardName: string; columnName: string };

export function flattenTasks(boards: IBoard[]): FlatTask[] {
  return boards.flatMap((b) => b.columns.flatMap((c) => c.tasks.map((t) => ({ ...t, boardId: b.id, boardName: b.name, columnId: c.id, columnName: c.name }))));
}

export const isTaskDone = (t: Pick<ITask, "completedDate" | "status">) => isDone(t);

/** Today's date in this browser's time zone (YYYY-MM-DD). */
export function todayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const weekDays = (day: string = todayKey()) => weekOf(day);
export const lastNDays = (n: number, end: string = todayKey()) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));
export { addDays };

/** Re-render every `ms` milliseconds (for running timers). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

export function newClientId(prefix = "id"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Message from an RTK Query .unwrap() rejection (our base query rejects with a string). */
export function errMsg(e: unknown, fallback = "Something went wrong"): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return fallback;
}
