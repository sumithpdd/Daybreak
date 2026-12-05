"use client";

import { useEffect, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import { useFetchDayQuery, useSaveDailyLogMutation, useSummariseDayMutation } from "@/redux/services/apiSlice";
import { formatMinutes } from "@/domain/constants";
import { errMsg, todayKey } from "@/lib/hub/helpers";

const MOODS = ["😫", "😕", "😐", "🙂", "😄"];

export default function LogPage() {
  const today = todayKey();
  const [day, setDay] = useState(today);
  const { data: facts, isFetching } = useFetchDayQuery(day);
  const [saveLog, { isLoading: saving }] = useSaveDailyLogMutation();
  const [summarise, { isLoading: aiBusy }] = useSummariseDayMutation();

  const [notes, setNotes] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [aiError, setAiError] = useState("");

  useEffect(() => {
    if (isFetching || !facts) return;
    setNotes(facts.notes || "");
    setMood(facts.mood ?? null);
  }, [facts, isFetching]);

  const save = (nextMood = mood) => saveLog({ date: day, notes, mood: nextMood });

  const runSummary = async () => {
    setAiError("");
    try {
      await save();
      await summarise(day).unwrap();
    } catch (e) {
      setAiError(errMsg(e, "Summary failed"));
    }
  };

  return (
    <HubPage title="Daily log" actions={<input type="date" value={day} onChange={(e) => setDay(e.target.value || today)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />}>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title="Summary"
            right={
              <button onClick={runSummary} disabled={aiBusy} className="rounded-lg bg-blue-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60">
                {aiBusy ? "Writing…" : facts?.summary ? "✨ Rewrite with Gemini" : "✨ Summarise with Gemini"}
              </button>
            }
          >
            {aiError && <p className="mb-2 text-sm text-red-600">{aiError}</p>}
            {facts?.summary ? (
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{facts.summary}</div>
            ) : (
              <p className="text-sm text-gray-500">No summary yet. Gemini uses the tasks, time, habits and notes on this page.</p>
            )}
          </Card>

          <Card title="Notes">
            <div className="mb-3 flex items-center gap-2">
              <span className="text-sm text-gray-500">Mood</span>
              {MOODS.map((m, i) => (
                <button
                  key={m}
                  onClick={() => {
                    const next = mood === i + 1 ? null : i + 1;
                    setMood(next);
                    void save(next);
                  }}
                  className={`rounded-lg px-2 py-1 text-xl ${mood === i + 1 ? "bg-blue-100 ring-2 ring-blue-400" : "hover:bg-gray-100"}`}
                >
                  {m}
                </button>
              ))}
            </div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => save()} rows={8} placeholder="What happened today? Wins, blockers, ideas…" className="w-full rounded-lg border border-gray-200 p-3 text-sm" />
            <div className="mt-2 flex justify-end">
              <button onClick={() => save()} disabled={saving} className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
            </div>
          </Card>

          <Card title={`Completed (${facts?.completedTasks.length ?? 0})`}>
            {!facts?.completedTasks.length ? (
              <p className="text-sm text-gray-500">No tasks completed on this day.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {facts.completedTasks.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2">
                    <span className="text-gray-800">✓ {t.title}</span>
                    <span className="text-gray-400">{t.area === "work" ? "Work" : "Personal"}{t.kind === "learning" ? " · Learning" : ""} · {t.board}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Time" right={<span className="text-sm font-semibold text-gray-600">{formatMinutes(facts?.trackedMin || 0)}</span>}>
            {!facts?.timeByActivity.length ? (
              <p className="text-sm text-gray-500">No time tracked.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {facts.timeByActivity.map((a) => (
                  <li key={a.name} className="flex justify-between gap-2">
                    <span className="text-gray-700">{a.name}</span>
                    <span className="tabular-nums text-gray-500">{formatMinutes(a.minutes)}</span>
                  </li>
                ))}
              </ul>
            )}
            {!!facts?.focusMin && <p className="mt-3 text-xs text-gray-400">Focus: {formatMinutes(facts.focusMin)}</p>}
          </Card>

          <Card title="Habits">
            {!facts?.habits.length ? (
              <p className="text-sm text-gray-500">No habits set up.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {facts.habits.map((h) => (
                  <li key={h.name} className={h.done ? "text-gray-800" : "text-gray-400"}>{h.done ? "✓" : "○"} {h.name}</li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Due in the next 3 days">
            {!facts?.openTasksDueSoon.length ? (
              <p className="text-sm text-gray-500">Nothing due soon.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {facts.openTasksDueSoon.slice(0, 10).map((t) => (
                  <li key={t.id} className="flex justify-between gap-2"><span className="truncate text-gray-800">{t.title}</span><span className="shrink-0 text-gray-400">{t.due?.slice(5)}</span></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </HubPage>
  );
}
