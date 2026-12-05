"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import { useFetchActivitiesQuery, useFetchBoardsQuery, useFetchTimeEntriesQuery, useLogFocusSessionMutation } from "@/redux/services/apiSlice";
import { flattenTasks, formatClock, isTaskDone, timeOf, todayKey } from "@/lib/hub/helpers";
import { formatMinutes } from "@/domain/constants";

type Phase = "focus" | "break";

// The timer state survives a page reload (localStorage), so a running focus
// block isn't lost if you navigate away.
const STORE = "hub.focus.v1";

type Saved = { phase: Phase; endsAt: number | null; startedAt: number | null; remaining: number; focusMin: number; breakMin: number; taskId: string; activityId: string; round: number };

function load(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "null");
  } catch {
    return null;
  }
}

export default function FocusPage() {
  const { data: boards = [] } = useFetchBoardsQuery();
  const { data: activities = [] } = useFetchActivitiesQuery();
  const today = todayKey();
  const { data: todayEntries = [] } = useFetchTimeEntriesQuery({ from: today, to: today });
  const [logFocus] = useLogFocusSessionMutation();

  const [focusMin, setFocusMin] = useState(25);
  const [breakMin, setBreakMin] = useState(5);
  const [phase, setPhase] = useState<Phase>("focus");
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(25 * 60);
  const [taskId, setTaskId] = useState("");
  const [activityId, setActivityId] = useState("");
  const [round, setRound] = useState(1);
  const [, tick] = useState(0);
  const loaded = useRef(false);

  useEffect(() => {
    const s = load();
    if (s) {
      setPhase(s.phase); setEndsAt(s.endsAt); setStartedAt(s.startedAt); setRemaining(s.remaining);
      setFocusMin(s.focusMin); setBreakMin(s.breakMin); setTaskId(s.taskId); setActivityId(s.activityId); setRound(s.round);
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ phase, endsAt, startedAt, remaining, focusMin, breakMin, taskId, activityId, round }));
    } catch {}
  }, [phase, endsAt, startedAt, remaining, focusMin, breakMin, taskId, activityId, round]);

  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const left = endsAt ? Math.max(0, (endsAt - Date.now()) / 1000) : remaining;
  const total = (phase === "focus" ? focusMin : breakMin) * 60;
  const pct = Math.min(100, Math.max(0, ((total - left) / total) * 100));

  const openTasks = useMemo(() => flattenTasks(boards).filter((t) => !isTaskDone(t)), [boards]);
  const focusToday = todayEntries.filter((e) => e.source === "focus");
  const focusTodayMin = focusToday.reduce((s, e) => s + (e.durationMin || 0), 0);

  const finishFocus = (completed: boolean) => {
    if (!startedAt) return;
    const end = Date.now();
    const actualMin = Math.round((end - startedAt) / 60000);
    if (actualMin >= 1) {
      logFocus({
        taskId: taskId || null,
        activityId: activityId || null,
        plannedMin: focusMin,
        actualMin,
        completed,
        start: new Date(startedAt).toISOString(),
        end: new Date(end).toISOString(),
      });
    }
  };

  // Phase finished.
  useEffect(() => {
    if (!endsAt || left > 0) return;
    if (phase === "focus") {
      finishFocus(true);
      notify("Focus block done", `Take a ${breakMin}-minute break.`);
      setPhase("break");
      setStartedAt(Date.now());
      setEndsAt(Date.now() + breakMin * 60_000);
    } else {
      notify("Break over", "Ready for the next focus block?");
      setPhase("focus");
      setRound((r) => r + 1);
      setEndsAt(null);
      setStartedAt(null);
      setRemaining(focusMin * 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, endsAt]);

  const startPause = () => {
    if (endsAt) {
      setRemaining(left);
      setEndsAt(null);
    } else {
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
      if (!startedAt) setStartedAt(Date.now());
      setEndsAt(Date.now() + left * 1000);
    }
  };

  const reset = (save: boolean) => {
    if (save && phase === "focus") finishFocus(false);
    setEndsAt(null);
    setStartedAt(null);
    setPhase("focus");
    setRemaining(focusMin * 60);
  };

  const idle = !endsAt && !startedAt;

  return (
    <HubPage title="Focus">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-col items-center gap-6 py-6">
            <p className={`text-sm font-semibold uppercase tracking-widest ${phase === "focus" ? "text-blue-600" : "text-green-600"}`}>
              {phase === "focus" ? `Focus · round ${round}` : "Break"}
            </p>
            <div className="relative h-64 w-64">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle cx="50" cy="50" r="45" fill="none" stroke="#e5e7eb" strokeWidth="6" />
                <circle cx="50" cy="50" r="45" fill="none" stroke={phase === "focus" ? "#2d9cef" : "#22c55e"} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 282.7} 282.7`} />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-5xl font-bold tabular-nums text-gray-800">{formatClock(left)}</div>
            </div>
            <div className="flex gap-3">
              <button onClick={startPause} className="rounded-xl bg-blue-500 px-6 py-3 text-lg font-semibold text-white hover:bg-blue-600">
                {endsAt ? "Pause" : startedAt ? "Resume" : "Start"}
              </button>
              {!idle && (
                <button onClick={() => reset(true)} className="rounded-xl bg-gray-100 px-6 py-3 text-lg font-semibold text-gray-700 hover:bg-gray-200" title="Stop and save the minutes done so far">
                  Stop
                </button>
              )}
            </div>

            <div className="grid w-full max-w-xl gap-3 sm:grid-cols-2">
              <label className="text-sm text-gray-600">
                Task
                <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2">
                  <option value="">No task</option>
                  {openTasks.map((t) => <option key={t.id} value={t.id}>{t.title} · {t.boardName}</option>)}
                </select>
              </label>
              <label className="text-sm text-gray-600">
                Activity
                <select value={activityId} onChange={(e) => setActivityId(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2">
                  <option value="">No activity</option>
                  {activities.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <label className="text-sm text-gray-600">
                Focus minutes
                <input type="number" min={5} max={120} value={focusMin} disabled={!idle} onChange={(e) => { const v = Number(e.target.value) || 25; setFocusMin(v); setRemaining(v * 60); }} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2" />
              </label>
              <label className="text-sm text-gray-600">
                Break minutes
                <input type="number" min={1} max={60} value={breakMin} disabled={!idle} onChange={(e) => setBreakMin(Number(e.target.value) || 5)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2" />
              </label>
            </div>
          </div>
        </Card>

        <Card title="Today" right={<span className="text-sm font-semibold text-gray-600">{formatMinutes(focusTodayMin)}</span>}>
          {focusToday.length === 0 ? (
            <p className="text-sm text-gray-500">No focus blocks yet today. Each finished block is saved as tracked time and added to the task's time spent.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {focusToday.map((e) => (
                <li key={e.id} className="flex justify-between">
                  <span className="text-gray-600">{timeOf(e.start)}–{e.end ? timeOf(e.end) : ""}</span>
                  <span className="font-medium tabular-nums text-gray-800">{formatMinutes(e.durationMin || 0)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </HubPage>
  );
}

function notify(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body, icon: "/icon-192.png" });
  } catch {}
}
