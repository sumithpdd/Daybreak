"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import HubPage from "../components/hub/HubPage";
import {
  useCreateTagMutation,
  useDeleteTagMutation,
  useFetchBoardsQuery,
  useFetchTagsQuery,
  useUpdateTagMutation,
  type ITag,
} from "@/redux/services/apiSlice";

type Row = { id: string; title: string; boardName: string; tags: string[] };

export default function TagsPage() {
  const { data: tags = [], isLoading } = useFetchTagsQuery();
  const { data: boards = [] } = useFetchBoardsQuery();
  const [createTag] = useCreateTagMutation();
  const [updateTag] = useUpdateTagMutation();
  const [deleteTag] = useDeleteTagMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState("#7c3aed");
  const [editing, setEditing] = useState<ITag | null>(null);

  const tasks = useMemo<Row[]>(() => {
    const rows: Row[] = [];
    for (const board of boards) {
      for (const column of board.columns || []) {
        for (const task of column.tasks || []) rows.push({ id: task.id, title: task.title, boardName: board.name, tags: task.tags || [] });
      }
    }
    return rows;
  }, [boards]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of tasks) for (const id of task.tags) map.set(id, (map.get(id) || 0) + 1);
    return map;
  }, [tasks]);

  const max = Math.max(1, ...tags.map((tag) => counts.get(tag.id) || 0));
  const cloud = tags
    .filter((tag) => tag.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice()
    .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || a.name.localeCompare(b.name));
  const visibleTasks = selected ? tasks.filter((task) => task.tags.includes(selected)) : tasks;
  const untagged = tasks.filter((task) => task.tags.length === 0).length;
  const chosen = tags.find((tag) => tag.id === selected);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (editing) await updateTag({ tagId: editing.id, tagData: { name: trimmed, color } });
    else await createTag({ name: trimmed, color });
    setName("");
    setEditing(null);
  };

  return (
    <HubPage title="Tags">
      <p className="mb-4 max-w-2xl text-sm text-gray-600">
        The cloud is every tag you have. Size is how many tasks use it. Select one to filter, or edit it here.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter tags" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <span className="text-xs text-gray-500">{tags.length} tags · {tasks.length} tasks · {untagged} untagged</span>
      </div>

      {isLoading ? (
        <p className="text-gray-500">Loading…</p>
      ) : cloud.length === 0 ? (
        <p className="text-sm text-gray-500">No tags yet. Add one below, then put it on a task.</p>
      ) : (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-4">
          {cloud.map((tag) => {
            const count = counts.get(tag.id) || 0;
            const on = selected === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => setSelected(on ? null : tag.id)}
                className={`rounded-full px-3 py-1 font-medium text-white ${on ? "ring-2 ring-offset-2 ring-gray-800" : ""}`}
                style={{ backgroundColor: tag.color || "#64748b", fontSize: `${12 + Math.round((count / max) * 14)}px` }}
                title={`${count} task${count === 1 ? "" : "s"}`}
              >
                {tag.icon ? `${tag.icon} ` : ""}{tag.name}
                <span className="ml-1 text-[0.75em] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-2 text-sm font-semibold text-gray-800">
            {chosen ? `${chosen.name} · ${counts.get(chosen.id) || 0} tasks` : `All tasks · ${visibleTasks.length}`}
          </h2>
          <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
            {visibleTasks.length === 0 && <li className="p-4 text-sm text-gray-500">Nothing uses this tag.</li>}
            {visibleTasks.map((task) => (
              <li key={task.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                <Link href={`/board?task=${task.id}`} className="min-w-0 flex-1 truncate font-medium text-gray-900 hover:text-violet-700">{task.title}</Link>
                <span className="shrink-0 text-xs text-gray-400">{task.boardName}</span>
                <span className="shrink-0 text-xs text-gray-400">{task.tags.length} tags</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-gray-800">{editing ? "Edit tag" : "New tag"}</h2>
          <div className="mt-3 space-y-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <label className="flex items-center gap-2 text-xs text-gray-500">
              Colour
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={save} className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white">Save</button>
              {editing && (
                <button
                  type="button"
                  onClick={async () => {
                    if (confirm(`Delete ${editing.name}? Tasks keep their other tags.`)) {
                      await deleteTag(editing.id);
                      if (selected === editing.id) setSelected(null);
                      setEditing(null);
                      setName("");
                    }
                  }}
                  className="rounded-lg px-3 py-1.5 text-sm text-red-600"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
          <ul className="mt-4 max-h-64 space-y-1 overflow-auto text-sm">
            {tags.map((tag) => (
              <li key={tag.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-gray-50"
                  onClick={() => {
                    setEditing(tag);
                    setName(tag.name);
                    setColor(tag.color || "#7c3aed");
                  }}
                >
                  <span>{tag.name}</span>
                  <span className="text-xs text-gray-400">{counts.get(tag.id) || 0}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </HubPage>
  );
}
