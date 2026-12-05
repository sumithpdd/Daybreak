"use client";

// Morning page card: running timer + quick-start activities, today's habits,
// and Gemini quick add. Uses the dark morning design tokens.

import Link from "next/link";
import { useState } from "react";
import {
  useFetchActivitiesQuery,
  useFetchRunningEntryQuery,
  useStartTimerMutation,
  useStopTimerMutation,
  useFetchHabitsQuery,
  useFetchHabitLogsQuery,
  useSetHabitCountMutation,
  useFetchBoardsQuery,
  useFetchTagsQuery,
  useAddTaskMutation,
  useQuickAddMutation,
} from "@/redux/services/apiSlice";
import { useSession } from "@/lib/session";
import { errMsg, formatClock, todayKey, useNow } from "@/lib/hub/helpers";
import type { Area, Kind, Priority } from "@/domain/types";

type Draft = { title: string; area: Area; kind: Kind; priority: Priority | null; dueDate: string | null; boardName: string | null; tags: string[]; timeEstimateMin: number | null; notes: string | null };

export default function HubTodayCard() {
  const { data: session } = useSession();
  const today = todayKey();
  const { data: activities = [] } = useFetchActivitiesQuery(undefined, { skip: !session });
  const { data: running } = useFetchRunningEntryQuery(undefined, { skip: !session, pollingInterval: 60_000 });
  const { data: habits = [] } = useFetchHabitsQuery(undefined, { skip: !session });
  const { data: logs = [] } = useFetchHabitLogsQuery({ from: today, to: today }, { skip: !session });
  const { data: boards = [] } = useFetchBoardsQuery(undefined, { skip: !session });
  const { data: tags = [] } = useFetchTagsQuery(undefined, { skip: !session });
  const [startTimer] = useStartTimerMutation();
  const [stopTimer] = useStopTimerMutation();
  const [setCount] = useSetHabitCountMutation();
  const [addTask] = useAddTaskMutation();
  const [quickAdd] = useQuickAddMutation();
  const now = useNow();

  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  if (!session) return null;

  const runningAct = activities.find((a) => a.id === running?.activityId);
  const dailyHabits = habits.filter((h) => !h.archived && h.frequency === "daily");
  const count = (id: string) => logs.find((l) => l.habitId === id)?.count || 0;

  const askGemini = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await quickAdd({ text, create: false }).unwrap();
      setDraft(r.draft as unknown as Draft);
    } catch (e) {
      setMsg(errMsg(e, "Quick add failed"));
    } finally {
      setBusy(false);
    }
  };

  const createTask = async (d: Draft) => {
    const board = boards.find((b) => b.name === d.boardName && b.role !== "viewer");
    try {
      const task = await addTask({
        boardId: board?.id,
        taskData: {
          title: d.title,
          area: d.area,
          kind: d.kind,
          priority: d.priority || undefined,
          notes: d.notes || undefined,
          tags: tags.filter((t) => d.tags.includes(t.name)).map((t) => t.id),
          dueDate: d.dueDate || undefined,
          timeEstimate: d.timeEstimateMin || undefined,
        },
      }).unwrap();
      setMsg(`Added "${task.title}" to ${boards.find((b) => b.id === task.boardId)?.name || "your board"}.`);
    } catch (e) {
      setMsg(errMsg(e, "Couldn't add the task"));
      return;
    }
    setDraft(null);
    setText("");
  };

  return (
    <section className="rounded-3xl border border-border bg-surface/70 p-6 shadow-card backdrop-blur-sm sm:p-7">
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Timer */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight">Tracking</h2>
            <Link href="/time" className="text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-accent-light">Time →</Link>
          </div>
          {running ? (
            <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: `${runningAct?.color || "#2d9cef"}33` }}>
              <span className="text-2xl font-bold tabular-nums">{formatClock((now - new Date(running.start).getTime()) / 1000)}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{runningAct?.name || "No activity"}</span>
              <button onClick={() => stopTimer()} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20">Stop</button>
            </div>
          ) : (
            <p className="mb-2 text-sm text-text-muted">Nothing running.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {activities.filter((a) => !a.archived).slice(0, 8).map((a) => (
              <button key={a.id} onClick={() => startTimer({ activityId: a.id })} className="rounded-full px-3 py-1 text-xs font-semibold text-white hover:opacity-90" style={{ background: a.color }}>
                {a.name}
              </button>
            ))}
            {activities.length === 0 && <Link href="/time" className="text-sm text-accent-light">Set up activities →</Link>}
          </div>
        </div>

        {/* Habits */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight">Habits</h2>
            <Link href="/habits" className="text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-accent-light">All →</Link>
          </div>
          {dailyHabits.length === 0 ? (
            <Link href="/habits" className="text-sm text-accent-light">Add your first habit →</Link>
          ) : (
            <ul className="flex flex-col gap-2">
              {dailyHabits.map((h) => {
                const c = count(h.id);
                const done = c >= h.target;
                return (
                  <li key={h.id}>
                    <button
                      onClick={() => setCount({ habitId: h.id, date: today, count: done ? 0 : c + 1 })}
                      className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${done ? "border-transparent bg-accent/20 text-text-primary" : "border-border/70 bg-surface-2/50 text-text-muted hover:text-text-primary"}`}
                    >
                      <span>{done ? "✓" : "○"}</span>
                      <span className="flex-1 truncate">{h.icon} {h.name}</span>
                      {h.target > 1 && <span className="text-xs">{c}/{h.target}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Quick add */}
        <div>
          <h2 className="mb-3 text-xl font-bold tracking-tight">Quick add</h2>
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && askGemini()}
              placeholder="Call James Friday 3pm about Aggreko"
              className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-sm text-text-primary placeholder:text-text-muted"
            />
            <button onClick={askGemini} disabled={busy} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? "…" : "✨"}</button>
          </div>
          {draft && (
            <div className="mt-3 rounded-lg border border-border/70 bg-surface-2/50 p-3 text-sm">
              <p className="font-semibold">{draft.title}</p>
              <p className="text-xs text-text-muted">
                {[draft.area === "work" ? "Work" : "Personal", draft.kind !== "task" && draft.kind, draft.boardName, draft.dueDate && `due ${draft.dueDate}`, draft.tags.length ? draft.tags.join(", ") : null].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-2 flex gap-2">
                <button onClick={() => createTask(draft)} className="rounded-md bg-accent px-3 py-1 text-xs font-semibold text-white">Add task</button>
                <button onClick={() => setDraft(null)} className="rounded-md px-3 py-1 text-xs text-text-muted hover:text-text-primary">Cancel</button>
              </div>
            </div>
          )}
          {msg && <p className="mt-2 text-xs text-text-muted">{msg}</p>}
        </div>
      </div>
    </section>
  );
}
