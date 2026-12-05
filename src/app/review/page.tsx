"use client";

import Link from "next/link";
import HubPage, { Card } from "../components/hub/HubPage";
import { useCompleteTaskMutation, useFetchReviewQuery } from "@/redux/services/apiSlice";

export default function ReviewPage() {
  const { data, isLoading, error } = useFetchReviewQuery();
  const [completeTask] = useCompleteTaskMutation();

  return (
    <HubPage title="Review" actions={<Link href="/habits" className="text-sm font-medium text-blue-600 hover:underline">Habits</Link>}>
      {isLoading ? (
        <p className="text-gray-500">Loading…</p>
      ) : error ? (
        <p className="text-red-600">{String(error)}</p>
      ) : data ? (
        <div className="flex flex-col gap-6">
          <p className="text-sm text-gray-600">
            {data.open} open, {data.done} done, {data.date}. Due today is the work to finish. Everything else lists why it is still open, including duplicates and related tasks.
          </p>

          <Card title="Due today">
            {data.dueToday.length === 0 ? (
              <p className="text-sm text-gray-500">Nothing is due today.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {data.dueToday.map((t) => (
                  <TaskRow key={t.id} task={t} onDone={() => completeTask(t.id)} />
                ))}
              </ul>
            )}
          </Card>

          <Card title="Duplicate titles">
            {data.duplicates.length === 0 ? (
              <p className="text-sm text-gray-500">No two tasks share a title.</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {data.duplicates.map((g) => (
                  <li key={g.key}>
                    <p className="font-medium text-gray-800">{g.key}</p>
                    <ul className="mt-1 text-gray-600">
                      {g.tasks.map((t) => (
                        <li key={t.id}>
                          {t.done ? "Done" : t.status}
                          {t.boardName ? ` · ${t.boardName}` : ""}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Why the rest is still open">
            {data.stalled.length === 0 ? (
              <p className="text-sm text-gray-500">No other open tasks.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {data.stalled.map((t) => (
                  <TaskRow key={t.id} task={t} onDone={() => completeTask(t.id)} />
                ))}
              </ul>
            )}
          </Card>

          <Card title="Habits">
            {data.habits.length === 0 ? (
              <p className="text-sm text-gray-600">
                No habits yet. Daybreak did not have any to import. Add one on the Habits page and check it in each day. This review then shows the streak and whether yesterday was missed.
              </p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {data.habits.map((h) => (
                  <li key={h.id}>
                    <p className="font-medium text-gray-800">
                      {h.icon ? `${h.icon} ` : ""}
                      {h.name}
                      <span className="ml-2 font-normal text-gray-500">
                        {h.hits}/{h.possible}
                        {h.streak ? ` · streak ${h.streak}` : ""}
                      </span>
                    </p>
                    <p className="text-gray-600">{h.advice}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </HubPage>
  );
}

function TaskRow({
  task,
  onDone,
}: {
  task: {
    id: string;
    title: string;
    status: string;
    boardName?: string;
    area: string;
    priority?: string;
    reasons: string[];
    related: { id: string; title: string; why: string }[];
  };
  onDone: () => void;
}) {
  return (
    <li className="border-b border-gray-100 pb-4 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-gray-900">{task.title}</p>
          <p className="text-xs text-gray-500">
            {task.status}
            {task.boardName ? ` · ${task.boardName}` : ""} · {task.area}
            {task.priority ? ` · ${task.priority}` : ""}
          </p>
        </div>
        <button onClick={onDone} className="rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
          Mark done
        </button>
      </div>
      {task.reasons.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-gray-700">
          {task.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {task.related.length > 0 && (
        <p className="mt-2 text-sm text-gray-600">
          Related:{" "}
          {task.related.map((r, i) => (
            <span key={r.id}>
              {i > 0 ? "; " : ""}
              {r.title} <span className="text-gray-400">({r.why})</span>
            </span>
          ))}
        </p>
      )}
    </li>
  );
}
