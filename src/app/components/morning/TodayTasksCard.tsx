"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useFetchBoardsQuery, type ITask } from "@/redux/services/apiSlice";
import { useSession } from "@/lib/session";
import { addDays, todayKey } from "@/lib/hub/helpers";

type FlatTask = ITask & { boardName: string; columnName: string };

function isDone(t: FlatTask): boolean {
  const s = (t.status || t.columnName || "").toLowerCase();
  return !!t.completedDate || s.includes("done") || s.includes("complete");
}

function fmt(d?: string) {
  const day = (d || "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "";
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** First sentence of the task note, so the home row says what the task is for. */
export function taskBlurb(t: { notes?: string; stallNote?: string; description?: string }): string {
  const raw = (t.notes || t.stallNote || t.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const sentence = raw.split(/(?<=\.)\s/)[0];
  return sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence;
}

function TaskRow({ t, accent }: { t: FlatTask; accent?: "red" }) {
  const blurb = taskBlurb(t);
  return (
    <li>
      <Link href={`/board?task=${t.id}`} className="block rounded-lg border border-border/70 bg-surface-2/50 px-3 py-2 text-sm transition hover:border-accent/60">
      <div className="flex items-center gap-2">
        <span className="truncate text-text-primary">
          {t.type === "trip" ? "✈️ " : ""}
          {t.title}
        </span>
        <span className="ml-auto shrink-0 text-xs text-text-muted">{t.boardName}</span>
        {t.dueDate && (
          <span className={`shrink-0 text-xs ${accent === "red" ? "text-red-400" : "text-accent-light"}`}>
            {fmt(t.dueDate)}
          </span>
        )}
      </div>
      {blurb && <p className="mt-1 text-xs leading-relaxed text-text-muted">{blurb}</p>}
      </Link>
    </li>
  );
}

export default function TodayTasksCard() {
  const { data: session } = useSession();
  const { data: boards = [], isLoading } = useFetchBoardsQuery();

  const { today, soon, overdue, incompleteCount } = useMemo(() => {
    const day = todayKey();
    const horizon = addDays(day, 7);
    const all: FlatTask[] = [];
    for (const b of boards) {
      for (const c of b.columns || []) {
        for (const task of c.tasks || []) {
          all.push({ ...task, boardName: b.name, columnName: c.name });
        }
      }
    }
    const open = all.filter((t) => !isDone(t));
    const due = (t: FlatTask) => (t.dueDate || "").slice(0, 10);
    const today = open.filter((t) => due(t) === day).sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    const soon = open.filter((t) => due(t) > day && due(t) <= horizon).sort((a, b) => due(a).localeCompare(due(b)));
    const overdue = open.filter((t) => due(t) && due(t) < day).sort((a, b) => due(b).localeCompare(due(a)));
    return { today, soon, overdue, incompleteCount: open.length };
  }, [boards]);

  return (
    <section className="rounded-3xl border border-border bg-surface/70 p-6 shadow-card backdrop-blur-sm sm:p-7">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold tracking-tight">Today &amp; incomplete</h2>
        <Link href="/board" className="text-xs font-semibold uppercase tracking-wider text-text-muted transition hover:text-accent-light">
          Open board →
        </Link>
      </div>

      {!session ? (
        <p className="mt-4 text-sm text-text-muted">Sign in to see your tasks.</p>
      ) : isLoading ? (
        <p className="mt-4 text-sm text-text-muted">Loading tasks…</p>
      ) : (
        <div className="mt-4 space-y-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent-light">
              Due today ({today.length})
            </p>
            {today.length === 0 ? (
              <p className="text-sm text-text-muted">Nothing due today.</p>
            ) : (
              <ul className="flex flex-col gap-2">{today.map((t) => <TaskRow key={t.id} t={t} />)}</ul>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent-light">
              Next 7 days ({soon.length})
            </p>
            {soon.length === 0 ? (
              <p className="text-sm text-text-muted">Nothing due in the next 7 days.</p>
            ) : (
              <ul className="flex flex-col gap-2">{soon.map((t) => <TaskRow key={t.id} t={t} />)}</ul>
            )}
          </div>

          {overdue.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-red-400">
                Overdue ({overdue.length})
              </p>
              <ul className="flex flex-col gap-2">
                {overdue.map((t) => <TaskRow key={t.id} t={t} accent="red" />)}
              </ul>
            </div>
          )}

          <p className="text-xs text-text-muted">{incompleteCount} incomplete task{incompleteCount === 1 ? "" : "s"} in total.</p>
        </div>
      )}
    </section>
  );
}
