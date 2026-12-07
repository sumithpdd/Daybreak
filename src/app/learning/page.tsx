"use client";

import { useState } from "react";
import HubPage from "../components/hub/HubPage";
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
      <details className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
        <summary className="cursor-pointer text-sm font-semibold text-gray-800">New learning path</summary>
        <div className="mt-4">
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
        </div>
      </details>

      {isLoading ? (
        <p className="text-gray-500">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="text-gray-500">No learning paths yet.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {visible.map((p) => (
            <PathCard key={p.id} path={p} />
          ))}
        </div>
      )}
    </HubPage>
  );
}

function fmtDay(value?: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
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
  const linkedOkrs = path.steps.map((s) => s.okrId).filter((id): id is string => !!id).filter((id, i, all) => all.indexOf(id) === i).map((id) => okrById.get(id)).filter((o) => !!o);
  const stepsDone = path.steps.filter((s) => isTaskDone(s)).length;
  const stepPercent = path.steps.length ? Math.round((stepsDone / path.steps.length) * 100) : 0;
  const resourcesDone = path.resources.filter((r) => r.done).length;
  const later = path.steps.filter((s) => !!path.targetDate && (s.dueDate || "") > path.targetDate);
  const current = path.steps.filter((s) => !later.includes(s));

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

  const groups = [
    { id: "current", label: path.targetDate ? `Through ${fmtDay(path.targetDate)}` : "Steps", hint: "These are the steps for this closeout.", steps: current },
    { id: "later", label: path.targetDate ? `After ${fmtDay(path.targetDate)}` : "Later", hint: "Continuations. They are not required for the closeout.", steps: later },
  ].filter((group) => group.steps.length > 0);

  return (
    <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <header className="border-b border-violet-100 bg-violet-50/70 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-violet-600 px-2 py-0.5 font-semibold uppercase tracking-wide text-white">{path.status}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${path.area === "work" ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-800"}`}>{path.area === "work" ? "Work" : "Personal"}</span>
              {path.targetDate && <span className="text-gray-500">Target {fmtDay(path.targetDate)}</span>}
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-gray-900">{path.title}</h2>
            {path.goal && <p className="mt-2 max-w-3xl text-base text-gray-700">{path.goal}</p>}
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-3xl font-bold text-violet-700">{stepPercent}%</p>
              <p className="text-xs font-medium text-gray-600">{stepsDone} of {path.steps.length} steps</p>
              <p className="text-xs text-gray-400">{resourcesDone} of {path.resources.length} resources</p>
            </div>
            <select value={path.status} onChange={(e) => updatePath({ id: path.id, patch: { status: e.target.value as ILearningPath["status"] } })} className="rounded border border-gray-200 bg-white px-1.5 py-0.5 text-xs">
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="done">Done</option>
            </select>
            <button onClick={() => confirm(`Delete "${path.title}"? Its steps stay as learning tasks.`) && deletePath(path.id)} className="text-gray-400 hover:text-red-500" title="Delete path">✕</button>
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white">
          <div className="h-2 rounded-full bg-violet-500" style={{ width: `${stepPercent}%` }} />
        </div>
        <p className="mt-2 text-xs text-gray-500">The step count above is only the steps. Overall, including resources, this path is {path.progress.done} of {path.progress.total}.</p>
        {path.description && <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-gray-600">{path.description}</p>}
      </header>

      <div className="grid gap-6 px-5 py-5 sm:px-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {groups.map((group) => (
            <section key={group.id} className="mb-6">
              <h3 className="text-sm font-semibold text-gray-900">{group.label}</h3>
              <p className="mb-3 text-xs text-gray-500">{group.hint}</p>
              <ol className="border-l-2 border-violet-200">
                {group.steps.map((s) => {
                  const done = isTaskDone(s);
                  const goal = s.goalId ? goalById.get(s.goalId) : undefined;
                  const okr = s.okrId ? okrById.get(s.okrId) : undefined;
                  return (
                    <li key={s.id} className="relative pb-5 pl-5">
                      <span className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full ring-4 ring-white ${done ? "bg-violet-500" : "bg-white border-2 border-violet-400"}`} />
                      <div className="flex items-start gap-2">
                        <button
                          onClick={() => !done && completeTask(s.id)}
                          disabled={done}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${done ? "border-violet-500 bg-violet-500 text-white" : "border-gray-300 hover:border-violet-400"}`}
                          title={done ? "Done. Move it back on the board to reopen." : "Mark done"}
                        >
                          {done ? "✓" : ""}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {s.dueDate && <time className="text-xs font-semibold text-violet-700">{fmtDay(s.dueDate)}</time>}
                            {s.stage && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">{s.stage}</span>}
                          </div>
                          <a href={`/board?task=${s.id}`} className={`mt-0.5 block font-medium hover:text-violet-700 ${done ? "text-gray-400 line-through" : "text-gray-900"}`}>{s.title}</a>
                          {goal && <p className="text-xs text-gray-500">Goal: {goal.title}</p>}
                          {okr && <p className="text-xs text-gray-500">OKR: {okr.objective}</p>}
                          {s.resourceUrl && <a href={s.resourceUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">Course link</a>}
                          {s.notes && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-gray-600">{s.notes}</p>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          <div className="flex gap-2">
            <input value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOne()} placeholder="Add a step" className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
            <button onClick={addOne} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm text-white">Add</button>
          </div>
        </div>

        <aside className="space-y-5">
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Goals</h3>
            {linkedGoals.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No goal is linked to these steps.</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {linkedGoals.map((g) => (
                  <li key={g.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                    <p className="text-sm font-semibold text-gray-900">{g.icon ? `${g.icon} ` : ""}{g.title}</p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-wide text-gray-400">{g.kind} · {g.area}{g.quarter ? ` · ${g.quarter}` : ""}{g.targetDate ? ` · ${fmtDay(g.targetDate)}` : ""}</p>
                    {g.description && <p className="mt-1 text-xs leading-relaxed text-gray-600">{g.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">OKRs</h3>
            {linkedOkrs.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No step on this path has an OKR. A related task can still point at one. That link is on the step note.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm text-gray-700">
                {linkedOkrs.map((o) => (
                  <li key={o.id}>{o.objective}</li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Resources</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {path.resources.map((r) => (
                <li key={r.id} className="flex items-start gap-2">
                  <input type="checkbox" checked={r.done} onChange={() => toggleRes(r.id)} className="mt-1" />
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer" className={`text-blue-600 hover:underline ${r.done ? "line-through opacity-60" : ""}`}>{r.title}</a>
                  ) : (
                    <span className={r.done ? "text-gray-400 line-through" : "text-gray-800"}>{r.title}</span>
                  )}
                </li>
              ))}
              {path.resources.length === 0 && <li className="text-gray-400">No resources yet.</li>}
            </ul>
            <div className="mt-3 flex flex-col gap-2">
              <input value={resTitle} onChange={(e) => setResTitle(e.target.value)} placeholder="Resource title" className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
              <input value={resUrl} onChange={(e) => setResUrl(e.target.value)} placeholder="https://" className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
              <button onClick={addRes} className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-700">Add resource</button>
            </div>
          </section>
        </aside>
      </div>
    </article>
  );
}
