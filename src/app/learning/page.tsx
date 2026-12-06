"use client";

import { useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import {
  useFetchLearningPathsQuery,
  useFetchGoalsQuery,
  useFetchOKRsQuery,
  useCreateLearningPathMutation,
  useUpdateLearningPathMutation,
  useDeleteLearningPathMutation,
  useAddLearningStepMutation,
  useCompleteTaskMutation,
  type ILearningPath,
} from "@/redux/services/apiSlice";
import { errMsg, isTaskDone, newClientId } from "@/lib/hub/helpers";

export default function LearningPage() {
  const { data: paths = [], isLoading } = useFetchLearningPathsQuery();
  const [createPath] = useCreateLearningPathMutation();
  const [title, setTitle] = useState("");
  const [area, setArea] = useState<"work" | "personal">("personal");
  const [goal, setGoal] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [error, setError] = useState("");
  const [showDone, setShowDone] = useState(false);

  const add = async () => {
    if (!title.trim()) return;
    setError("");
    try {
      await createPath({ title: title.trim(), area, goal: goal || undefined, targetDate: targetDate || undefined, status: "active" }).unwrap();
      setTitle("");
      setGoal("");
      setTargetDate("");
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const visible = paths.filter((p) => showDone || p.status !== "done");

  return (
    <HubPage
      title="Learning paths"
      actions={
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show finished
        </label>
      }
    >
      <Card title="New learning path" className="mb-6">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="min-w-56 flex-1 text-gray-600">
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="SitecoreAI developer certification" className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2" />
          </label>
          <label className="min-w-56 flex-1 text-gray-600">
            Goal
            <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Pass the exam by March" className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2" />
          </label>
          <label className="text-gray-600">
            Area
            <select value={area} onChange={(e) => setArea(e.target.value as "work" | "personal")} className="mt-1 block rounded-lg border border-gray-200 px-3 py-2">
              <option value="personal">🏡 Personal</option>
              <option value="work">💼 Work</option>
            </select>
          </label>
          <label className="text-gray-600">
            Target date
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="mt-1 block rounded-lg border border-gray-200 px-3 py-2" />
          </label>
          <button onClick={add} className="rounded-lg bg-blue-500 px-4 py-2 font-medium text-white hover:bg-blue-600">Create</button>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <p className="mt-3 text-xs text-gray-400">Steps are learning tasks on your Learning board, so they also show on the Kanban, calendar and in time tracking. You can also ask Claude or the chat to “create a learning path for … with these steps”.</p>
      </Card>

      {isLoading ? (
        <p className="text-gray-500">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="text-gray-500">No learning paths yet.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {visible.map((p) => (
            <PathCard key={p.id} path={p} />
          ))}
        </div>
      )}
    </HubPage>
  );
}

function PathCard({ path }: { path: ILearningPath }) {
  const { data: goals = [] } = useFetchGoalsQuery();
  const { data: okrs = [] } = useFetchOKRsQuery();
  const [addStep] = useAddLearningStepMutation();
  const [updatePath] = useUpdateLearningPathMutation();
  const [deletePath] = useDeleteLearningPathMutation();
  const [completeTask] = useCompleteTaskMutation();
  const [step, setStep] = useState("");
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const okrById = new Map(okrs.map((o) => [o.id, o]));
  const linkedGoals = path.steps.map((s) => s.goalId).filter((id): id is string => !!id).filter((id, i, all) => all.indexOf(id) === i).map((id) => goalById.get(id)).filter((g) => !!g);

  const addOne = () => {
    if (!step.trim()) return;
    addStep({ pathId: path.id, title: step.trim() });
    setStep("");
  };

  const addRes = () => {
    if (!resTitle.trim()) return;
    updatePath({ id: path.id, patch: { resources: [...path.resources, { id: newClientId("res"), title: resTitle.trim(), url: resUrl.trim() || undefined, done: false }] } });
    setResTitle("");
    setResUrl("");
  };

  const toggleRes = (id: string) => updatePath({ id: path.id, patch: { resources: path.resources.map((r) => (r.id === id ? { ...r, done: !r.done } : r)) } });

  return (
    <Card
      title={path.title}
      right={
        <div className="flex items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${path.area === "work" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}`}>{path.area === "work" ? "Work" : "Personal"}</span>
          <select value={path.status} onChange={(e) => updatePath({ id: path.id, patch: { status: e.target.value as ILearningPath["status"] } })} className="rounded border border-gray-200 px-1.5 py-0.5">
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="done">Done</option>
          </select>
          <button onClick={() => confirm(`Delete "${path.title}"? Its steps stay as learning tasks.`) && deletePath(path.id)} className="text-gray-400 hover:text-red-500" title="Delete path">✕</button>
        </div>
      }
    >
      {(path.goal || path.targetDate) && (
        <p className="mb-3 text-sm text-gray-600">
          {path.goal}
          {path.targetDate && <span className="text-gray-400"> · by {path.targetDate}</span>}
        </p>
      )}
      {path.description && <p className="mb-3 whitespace-pre-wrap text-sm text-gray-600">{path.description}</p>}
      {linkedGoals.length > 0 && (
        <div className="mb-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Goals</p>
          <ul className="space-y-1 text-sm text-gray-700">
            {linkedGoals.map((g) => (
              <li key={g.id}>
                {g.icon ? `${g.icon} ` : ""}{g.title}
                <span className="text-gray-400"> · {g.kind} · {g.area}{g.quarter ? ` · ${g.quarter}` : ""}{g.targetDate ? ` · by ${g.targetDate}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mb-4">
        <div className="mb-1 flex justify-between text-xs text-gray-500">
          <span>{path.progress.done} of {path.progress.total} done</span>
          <span>{path.progress.percent}%</span>
        </div>
        <div className="h-2 rounded-full bg-gray-100">
          <div className="h-2 rounded-full bg-violet-500" style={{ width: `${path.progress.percent}%` }} />
        </div>
      </div>

      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Steps</p>
      <ol className="mb-3 space-y-3 text-sm">
        {path.steps.map((s, i) => {
          const done = isTaskDone(s);
          const goal = s.goalId ? goalById.get(s.goalId) : undefined;
          const okr = s.okrId ? okrById.get(s.okrId) : undefined;
          return (
            <li key={s.id} className="flex items-start gap-2">
              <button
                onClick={() => !done && completeTask(s.id)}
                disabled={done}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${done ? "border-violet-500 bg-violet-500 text-white" : "border-gray-300 hover:border-violet-400"}`}
                title={done ? "Done (move it back on the board to reopen)" : "Mark done"}
              >
                {done ? "✓" : ""}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={done ? "text-gray-400 line-through" : "text-gray-800"}>{i + 1}. {s.title}</span>
                  {s.stage && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-xs text-violet-700">{s.stage}</span>}
                  {s.resourceUrl && <a href={s.resourceUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-500 hover:underline">link</a>}
                  {s.dueDate && <span className="text-xs text-gray-400">{s.dueDate.slice(0, 10)}</span>}
                </div>
                {(goal || okr) && (
                  <p className="text-xs text-gray-500">
                    {goal && <span>Goal: {goal.title}</span>}
                    {goal && okr && <span> · </span>}
                    {okr && <span>OKR: {okr.objective}</span>}
                  </p>
                )}
                {s.notes && <p className="whitespace-pre-wrap text-xs text-gray-500">{s.notes}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mb-4 flex gap-2">
        <input value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOne()} placeholder="Add a step" className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
        <button onClick={addOne} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm text-white">Add</button>
      </div>

      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Resources</p>
      <ul className="mb-3 space-y-1 text-sm">
        {path.resources.map((r) => (
          <li key={r.id} className="flex items-center gap-2">
            <input type="checkbox" checked={r.done} onChange={() => toggleRes(r.id)} />
            {r.url ? (
              <a href={r.url} target="_blank" rel="noreferrer" className={`text-blue-600 hover:underline ${r.done ? "line-through opacity-60" : ""}`}>{r.title}</a>
            ) : (
              <span className={r.done ? "text-gray-400 line-through" : "text-gray-800"}>{r.title}</span>
            )}
          </li>
        ))}
        {path.resources.length === 0 && <li className="text-gray-400">No resources yet.</li>}
      </ul>
      <div className="flex gap-2">
        <input value={resTitle} onChange={(e) => setResTitle(e.target.value)} placeholder="Resource title" className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
        <input value={resUrl} onChange={(e) => setResUrl(e.target.value)} placeholder="https://…" className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
        <button onClick={addRes} className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-700">Add</button>
      </div>
    </Card>
  );
}
