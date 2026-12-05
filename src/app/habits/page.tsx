"use client";

import { useMemo, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import {
  useFetchHabitsQuery,
  useSaveHabitMutation,
  useDeleteHabitMutation,
  useFetchHabitLogsQuery,
  useSetHabitCountMutation,
  type IHabit,
} from "@/redux/services/apiSlice";
import { lastNDays } from "@/lib/hub/helpers";
import { habitAdvice, habitStreak } from "@/domain/rules";
import { ACTIVITY_COLORS } from "@/domain/constants";
import IconPicker from "../components/hub/IconPicker";

const DAYS = 28;

export default function HabitsPage() {
  const days = lastNDays(DAYS);
  const today = days[days.length - 1];
  const { data: habits = [] } = useFetchHabitsQuery();
  // Load a year of logs so streaks are right; the grid shows the last 4 weeks.
  const yearAgo = lastNDays(366)[0];
  const { data: logs = [] } = useFetchHabitLogsQuery({ from: yearAgo, to: today });
  const [saveHabit] = useSaveHabitMutation();
  const [deleteHabit] = useDeleteHabitMutation();
  const [setCount] = useSetHabitCountMutation();

  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [frequency, setFrequency] = useState<"daily" | "weekly">("daily");
  const [target, setTarget] = useState(1);
  const [showArchived, setShowArchived] = useState(false);

  const list = useMemo(() => habits.filter((h) => showArchived || !h.archived), [habits, showArchived]);

  const add = () => {
    if (!name.trim()) return;
    saveHabit({ name: name.trim(), icon: icon || undefined, frequency, target, color: ACTIVITY_COLORS[habits.length % ACTIVITY_COLORS.length], order: habits.length, archived: false });
    setName("");
    setIcon("");
    setTarget(1);
  };

  const bump = (h: IHabit, date: string, current: number) => {
    // Click cycles 0 → 1 → … → target → 0.
    const next = current >= Math.max(1, h.target) ? 0 : current + 1;
    setCount({ habitId: h.id, date, count: h.frequency === "weekly" ? (current ? 0 : 1) : next });
  };

  return (
    <HubPage
      title="Habits"
      actions={
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
      }
    >
      <Card title="Last 4 weeks" className="mb-6 overflow-x-auto">
        {list.length === 0 ? (
          <p className="text-sm text-gray-500">No habits yet. Add one below.</p>
        ) : (
          <table className="w-full border-separate border-spacing-1 text-sm">
            <thead>
              <tr>
                <th className="text-left font-medium text-gray-500">Habit</th>
                <th className="font-medium text-gray-500">Streak</th>
                {days.map((d) => (
                  <th key={d} className={`w-6 text-[10px] font-normal ${d === today ? "text-blue-600" : "text-gray-400"}`}>{Number(d.slice(8))}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((h) => {
                const counts = new Map(logs.filter((l) => l.habitId === h.id).map((l) => [l.date, l.count]));
                const s = habitStreak(h, counts, today);
                const advice = habitAdvice(h, counts, today);
                return (
                  <tr key={h.id} className={h.archived ? "opacity-50" : ""}>
                    <td className="pr-3 text-gray-800">
                      <div className="whitespace-nowrap">
                        {h.icon ? `${h.icon} ` : ""}{h.name}
                        <span className="ml-1 text-xs text-gray-400">{h.frequency === "weekly" ? `${h.target}×/wk` : h.target > 1 ? `${h.target}×/day` : ""}</span>
                      </div>
                      <p className="max-w-xs text-xs text-gray-500">{advice.advice}</p>
                    </td>
                    <td className="text-center font-semibold text-gray-700">{s ? `🔥 ${s}` : "–"}</td>
                    {days.map((d) => {
                      const c = counts.get(d) || 0;
                      const full = c >= h.target || (h.frequency === "weekly" && c > 0);
                      return (
                        <td key={d}>
                          <button
                            onClick={() => bump(h, d, c)}
                            title={`${d}: ${c}`}
                            className="h-6 w-6 rounded-md border border-gray-200"
                            style={{ background: c ? h.color : "transparent", opacity: c && !full ? 0.5 : 1 }}
                          />
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap pl-2 text-xs">
                      <button onClick={() => saveHabit({ id: h.id, name: h.name, archived: !h.archived })} className="text-gray-400 hover:text-gray-700">
                        {h.archived ? "Restore" : "Archive"}
                      </button>
                      {h.archived && (
                        <button onClick={() => confirm(`Delete "${h.name}"? Check-ins stay in the log.`) && deleteHabit(h.id)} className="ml-2 text-gray-400 hover:text-red-500">
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Add a habit">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <div className="w-full">
            <p className="mb-1 text-gray-600">Icon</p>
            <IconPicker value={icon} onChange={setIcon} />
          </div>
          <label className="min-w-48 flex-1 text-gray-600">Name<input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Walk 8k steps" className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2" /></label>
          <label className="text-gray-600">How often
            <select value={frequency} onChange={(e) => setFrequency(e.target.value as "daily" | "weekly")} className="mt-1 block rounded-lg border border-gray-200 px-3 py-2">
              <option value="daily">Daily</option>
              <option value="weekly">Times per week</option>
            </select>
          </label>
          <label className="text-gray-600">Target<input type="number" min={1} max={20} value={target} onChange={(e) => setTarget(Number(e.target.value) || 1)} className="mt-1 block w-20 rounded-lg border border-gray-200 px-3 py-2" /></label>
          <button onClick={add} className="rounded-lg bg-blue-500 px-4 py-2 font-medium text-white hover:bg-blue-600">Add habit</button>
        </div>
      </Card>
    </HubPage>
  );
}
