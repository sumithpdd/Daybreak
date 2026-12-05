"use client";

import { useMemo, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import IconPicker from "../components/hub/IconPicker";
import AiSuggestButton from "../components/hub/AiSuggestButton";
import { useAddTaskMutation, useCompleteTaskMutation, useDeleteGoalMutation, useFetchBoardsQuery, useFetchGoalsQuery, useSaveGoalMutation, type GoalView } from "@/redux/services/apiSlice";
import { quarterKey, quarterLabel, quarterOptions } from "@/domain/rules";
import { todayKey } from "@/lib/hub/helpers";

export default function GoalsPage() {
  const today = todayKey();
  const quarters = quarterOptions(today);
  const { data: goals = [], isLoading } = useFetchGoalsQuery();
  const { data: boards = [] } = useFetchBoardsQuery();
  const [saveGoal] = useSaveGoalMutation();
  const [deleteGoal] = useDeleteGoalMutation();
  const [addTask] = useAddTaskMutation();
  const [completeTask] = useCompleteTaskMutation();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("🎯");
  const [kind, setKind] = useState<"outcome" | "learning">("outcome");
  const [area, setArea] = useState<"work" | "personal">("work");
  const [quarter, setQuarter] = useState(quarterKey(today));
  const [taskTitle, setTaskTitle] = useState<Record<string, string>>({});

  const groups = useMemo(() => {
    const map = new Map<string, GoalView[]>();
    for (const g of goals) {
      const key = g.quarter || "ongoing";
      map.set(key, [...(map.get(key) || []), g]);
    }
    return [...map.entries()].sort((a, b) => (a[0] === "ongoing" ? 1 : b[0] === "ongoing" ? -1 : b[0].localeCompare(a[0])));
  }, [goals]);

  const create = async () => {
    if (!title.trim()) return;
    await saveGoal({ title: title.trim(), description: description.trim() || undefined, icon: icon || undefined, kind, area, quarter, status: "active" });
    setTitle("");
    setDescription("");
  };

  const addLinkedTask = async (goal: GoalView) => {
    const text = (taskTitle[goal.id] || "").trim();
    if (!text) return;
    const board = boards.find((b) => b.area === goal.area && b.role !== "viewer" && b.quarter === goal.quarter) || boards.find((b) => b.area === goal.area && b.role !== "viewer");
    await addTask({ boardId: board?.id, taskData: { title: text, area: goal.area, kind: goal.kind === "learning" ? "learning" : "task", goalId: goal.id } });
    setTaskTitle((prev) => ({ ...prev, [goal.id]: "" }));
  };

  return (
    <HubPage title="Goals">
      <p className="mb-6 text-sm text-gray-600">
        A goal is finished by its tasks. Progress is how many of those tasks are done. A learning goal is a skill or study target. An outcome is a result, such as shipping a site.
      </p>

      <Card title="New goal" className="mb-6">
        <div className="flex flex-col gap-3">
          <IconPicker value={icon} onChange={setIcon} />
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-gray-700">Title</label>
            <AiSuggestButton
              subject="goal"
              text={[title, description].filter(Boolean).join("\n")}
              onApply={(d) => {
                if (d.title) setTitle(d.title);
                if (d.description) setDescription(d.description);
                if (d.icon) setIcon(d.icon);
              }}
            />
          </div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What will be true when this is done?" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <label className="text-sm font-medium text-gray-700">Description</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="How you will know it is done" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-3 text-sm">
            <select value={kind} onChange={(e) => setKind(e.target.value as "outcome" | "learning")} className="rounded-lg border border-gray-200 px-3 py-2">
              <option value="outcome">Outcome</option>
              <option value="learning">Learning</option>
            </select>
            <select value={area} onChange={(e) => setArea(e.target.value as "work" | "personal")} className="rounded-lg border border-gray-200 px-3 py-2">
              <option value="work">Work</option>
              <option value="personal">Personal</option>
            </select>
            <select value={quarter} onChange={(e) => setQuarter(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2">
              {quarters.map((q) => (
                <option key={q} value={q}>{quarterLabel(q)}</option>
              ))}
            </select>
            <button onClick={create} className="rounded-lg bg-blue-500 px-4 py-2 font-medium text-white hover:bg-blue-600">Add goal</button>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <p className="text-gray-500">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-gray-500">No goals yet.</p>
      ) : (
        groups.map(([key, list]) => (
          <section key={key} className="mb-8">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">{key === "ongoing" ? "Ongoing" : quarterLabel(key)}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {list.map((g) => (
                <Card key={g.id}>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h3 className="text-lg font-semibold text-gray-900">
                      {g.icon ? `${g.icon} ` : ""}
                      {g.title}
                    </h3>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">{g.kind === "learning" ? "Learning" : "Outcome"}</span>
                  </div>
                  {g.description && <p className="mb-3 text-sm text-gray-600">{g.description}</p>}
                  <div className="mb-1 flex justify-between text-xs text-gray-500">
                    <span>{g.progress.done} of {g.progress.total} tasks done</span>
                    <span>{g.progress.percent}%</span>
                  </div>
                  <div className="mb-3 h-2 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${g.progress.percent}%` }} />
                  </div>
                  <ul className="mb-3 flex flex-col gap-1 text-sm">
                    {g.tasks.length === 0 && <li className="text-gray-400">No tasks linked yet.</li>}
                    {g.tasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-2">
                        <span className={t.done ? "text-gray-400 line-through" : "text-gray-800"}>{t.title}</span>
                        {!t.done && (
                          <button onClick={() => completeTask(t.id)} className="text-xs text-blue-600 hover:underline">Done</button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <input
                      value={taskTitle[g.id] || ""}
                      onChange={(e) => setTaskTitle((prev) => ({ ...prev, [g.id]: e.target.value }))}
                      placeholder="Task that finishes part of this goal"
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                    <button onClick={() => addLinkedTask(g)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-gray-50">Add</button>
                  </div>
                  <button onClick={() => confirm(`Delete "${g.title}"? Tasks stay on their boards.`) && deleteGoal(g.id)} className="mt-3 text-xs text-gray-400 hover:text-red-500">
                    Delete goal
                  </button>
                </Card>
              ))}
            </div>
          </section>
        ))
      )}
    </HubPage>
  );
}
