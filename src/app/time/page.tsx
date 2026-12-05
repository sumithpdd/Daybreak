"use client";

import { useMemo, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import {
  useFetchActivitiesQuery,
  useSaveActivityMutation,
  useFetchTimeEntriesQuery,
  useFetchRunningEntryQuery,
  useStartTimerMutation,
  useStopTimerMutation,
  useSaveTimeEntryMutation,
  useDeleteTimeEntryMutation,
  useFetchBoardsQuery,
  useEarlySyncMutation,
  type IActivity,
} from "@/redux/services/apiSlice";
import { ACTIVITY_COLORS, formatMinutes } from "@/domain/constants";
import { minutesBetween } from "@/domain/rules";
import { errMsg, flattenTasks, formatClock, isTaskDone, timeOf, todayKey, useNow, weekDays } from "@/lib/hub/helpers";

export default function TimePage() {
  const today = todayKey();
  const [day, setDay] = useState(today);
  const week = weekDays(day);
  const weekRange = { from: week[0], to: week[6] };

  const { data: activities = [] } = useFetchActivitiesQuery();
  const { data: running } = useFetchRunningEntryQuery(undefined, { pollingInterval: 60_000 });
  const { data: weekEntries = [] } = useFetchTimeEntriesQuery(weekRange);
  const { data: boards = [] } = useFetchBoardsQuery();
  const [startTimer] = useStartTimerMutation();
  const [stopTimer] = useStopTimerMutation();
  const [saveActivity] = useSaveActivityMutation();
  const [saveEntry] = useSaveTimeEntryMutation();
  const [deleteEntry] = useDeleteTimeEntryMutation();
  const [earlySync] = useEarlySyncMutation();
  const now = useNow();

  const [taskId, setTaskId] = useState("");
  const [note, setNote] = useState("");
  const [newName, setNewName] = useState("");
  const [syncMsg, setSyncMsg] = useState("");

  const visible = activities.filter((a) => !a.archived);
  const byId = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities]);
  const openTasks = useMemo(() => flattenTasks(boards).filter((t) => !isTaskDone(t)), [boards]);
  const taskTitle = (id?: string | null) => (id ? openTasks.find((t) => t.id === id)?.title || flattenTasks(boards).find((t) => t.id === id)?.title : undefined);

  const dayEntries = weekEntries.filter((e) => e.day === day);
  const mins = (e: { start: string; end: string | null; durationMin?: number }) => e.durationMin ?? minutesBetween(e.start, e.end, now);
  const dayTotal = dayEntries.reduce((s, e) => s + mins(e), 0);

  const weekByActivity = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of weekEntries) m.set(e.activityId || "none", (m.get(e.activityId || "none") || 0) + (e.durationMin ?? minutesBetween(e.start, e.end)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [weekEntries]);
  const weekMax = Math.max(1, ...weekByActivity.map(([, v]) => v));
  const weekTotal = weekByActivity.reduce((s, [, v]) => s + v, 0);

  const start = (a: IActivity) => {
    const task = openTasks.find((t) => t.id === taskId);
    startTimer({ activityId: a.id, taskId: task?.id || null, note: note || undefined });
  };

  const addActivity = () => {
    const name = newName.trim();
    if (!name) return;
    saveActivity({ name, color: ACTIVITY_COLORS[activities.length % ACTIVITY_COLORS.length], order: activities.length, archived: false });
    setNewName("");
  };

  const syncEarly = async () => {
    setSyncMsg("Syncing…");
    try {
      const r = await earlySync({ from: week[0], to: week[6] }).unwrap();
      setSyncMsg(`Imported ${r.timeEntries} entries and ${r.activities} activities from EARLY.`);
    } catch (e) {
      setSyncMsg(errMsg(e, "Sync failed"));
    }
  };

  const addManual = (form: FormData) => {
    const activityId = String(form.get("activity") || "") || null;
    const from = String(form.get("from") || "");
    const to = String(form.get("to") || "");
    if (!from || !to) return;
    const s = new Date(`${day}T${from}`);
    const e = new Date(`${day}T${to}`);
    if (e <= s) return;
    saveEntry({ activityId, start: s.toISOString(), end: e.toISOString(), note: String(form.get("note") || "") || undefined });
  };

  const runningActivity = running ? byId.get(running.activityId || "") : undefined;

  return (
    <HubPage
      title="Time"
      actions={
        <div className="flex items-center gap-2">
          <input type="date" value={day} onChange={(e) => setDay(e.target.value || today)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <button onClick={syncEarly} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200" title="Import this week from EARLY (Timeular)">
            ⟳ Sync EARLY
          </button>
        </div>
      }
    >
      {syncMsg && <p className="mb-4 text-sm text-gray-600">{syncMsg}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Track">
            {running ? (
              <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl p-4 text-white" style={{ background: runningActivity?.color || "#2d9cef" }}>
                <div className="text-4xl font-bold tabular-nums">{formatClock((now - new Date(running.start).getTime()) / 1000)}</div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{runningActivity?.name || "No activity"}</p>
                  <p className="truncate text-sm opacity-90">{[taskTitle(running.taskId), running.note].filter(Boolean).join(" · ") || `Started ${timeOf(running.start)}`}</p>
                </div>
                <button onClick={() => stopTimer()} className="rounded-lg bg-white/90 px-4 py-2 font-semibold text-gray-800 hover:bg-white">■ Stop</button>
              </div>
            ) : (
              <p className="mb-4 text-sm text-gray-500">Nothing running. Pick an activity to start, like flipping your tracker.</p>
            )}

            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {visible.map((a) => (
                <button
                  key={a.id}
                  onClick={() => start(a)}
                  className={`flex h-20 flex-col items-start justify-between rounded-xl p-3 text-left text-white shadow-sm transition hover:scale-[1.02] ${running?.activityId === a.id ? "ring-4 ring-offset-2" : ""}`}
                  style={{ background: a.color }}
                >
                  <span className="text-lg">{a.icon || "●"}</span>
                  <span className="truncate text-sm font-semibold">{a.name}</span>
                </button>
              ))}
              {visible.length === 0 && <p className="col-span-full text-sm text-gray-500">Add your activities below (for example Deep work, Meetings, Demos, Admin, GDG).</p>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
                <option value="">No task</option>
                {openTasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.title} · {t.boardName}</option>
                ))}
              </select>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            </div>

            <div className="mt-4 flex gap-2">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addActivity()} placeholder="New activity name" className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <button onClick={addActivity} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600">Add activity</button>
            </div>
          </Card>

          <Card title={`Entries · ${day === today ? "today" : day}`} right={<span className="text-sm font-semibold text-gray-600">{formatMinutes(dayTotal)}</span>}>
            {dayEntries.length === 0 ? (
              <p className="text-sm text-gray-500">No time tracked on this day.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {dayEntries.map((e) => {
                  const a = byId.get(e.activityId || "");
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: a?.color || "#94a3b8" }} />
                      <span className="w-28 shrink-0 tabular-nums text-gray-500">{timeOf(e.start)}–{e.end ? timeOf(e.end) : "now"}</span>
                      <span className="min-w-0 flex-1 truncate text-gray-800">
                        {a?.name || "No activity"}
                        {(taskTitle(e.taskId) || e.note) && <span className="text-gray-500"> · {[taskTitle(e.taskId), e.note].filter(Boolean).join(" · ")}</span>}
                      </span>
                      <span className="text-xs uppercase text-gray-400">{e.source}</span>
                      <span className="w-16 text-right font-medium tabular-nums text-gray-700">{formatMinutes(mins(e))}</span>
                      <button onClick={() => deleteEntry(e.id)} className="text-gray-400 hover:text-red-500" title="Delete entry">✕</button>
                    </li>
                  );
                })}
              </ul>
            )}

            <form action={addManual} className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4 text-sm">
              <span className="text-gray-500">Add manually:</span>
              <select name="activity" className="rounded-lg border border-gray-200 px-2 py-1.5">
                <option value="">No activity</option>
                {visible.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <input name="from" type="time" required className="rounded-lg border border-gray-200 px-2 py-1.5" />
              <span>to</span>
              <input name="to" type="time" required className="rounded-lg border border-gray-200 px-2 py-1.5" />
              <input name="note" placeholder="Note" className="min-w-32 flex-1 rounded-lg border border-gray-200 px-2 py-1.5" />
              <button className="rounded-lg bg-gray-800 px-3 py-1.5 font-medium text-white hover:bg-gray-700">Add</button>
            </form>
          </Card>
        </div>

        <Card title="This week" right={<span className="text-sm font-semibold text-gray-600">{formatMinutes(weekTotal)}</span>}>
          {weekByActivity.length === 0 ? (
            <p className="text-sm text-gray-500">No time tracked this week yet.</p>
          ) : (
            <ul className="space-y-3">
              {weekByActivity.map(([id, m]) => {
                const a = byId.get(id);
                return (
                  <li key={id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-gray-700">{a?.name || "No activity"}</span>
                      <span className="tabular-nums text-gray-500">{formatMinutes(m)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100">
                      <div className="h-2 rounded-full" style={{ width: `${(m / weekMax) * 100}%`, background: a?.color || "#94a3b8" }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 text-xs text-gray-400">Week of {week[0]}. Totals include focus sessions and EARLY imports.</p>
        </Card>
      </div>
    </HubPage>
  );
}
