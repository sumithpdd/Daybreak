"use client";

import { useState } from "react";
import { newClientId } from "@/lib/hub/helpers";
import type { ITask } from "@/redux/services/apiSlice";

type Session = NonNullable<ITask["sessions"]>[number];
type Learning = NonNullable<ITask["learnings"]>[number];

function when(session: Session): string {
  const clock = session.start && session.end ? `${session.start} to ${session.end}` : session.start || session.end || "";
  const day = (session.day || "").slice(0, 10);
  return [day, clock].filter(Boolean).join(" · ");
}

/** Sessions to attend and learnings to capture. Used on an event task. */
export default function EventLists({
  sessions = [],
  learnings = [],
  onChange,
}: {
  sessions?: Session[];
  learnings?: Learning[];
  onChange: (next: { sessions: Session[]; learnings: Learning[] }) => void;
}) {
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionDay, setSessionDay] = useState("");
  const [sessionStart, setSessionStart] = useState("");
  const [learningText, setLearningText] = useState("");
  const attended = sessions.filter((s) => s.attended).length;
  const captured = learnings.filter((l) => l.captured).length;
  const days = [...new Set(sessions.map((s) => s.day || ""))];

  const addSession = () => {
    const title = sessionTitle.trim();
    if (!title) return;
    const start = /^\d{2}:\d{2}$/.test(sessionStart) ? sessionStart : undefined;
    onChange({
      learnings,
      sessions: [...sessions, { id: newClientId("session"), title, day: sessionDay || undefined, start, attended: false }],
    });
    setSessionTitle("");
    setSessionStart("");
  };

  const addLearning = () => {
    const text = learningText.trim();
    if (!text) return;
    onChange({ sessions, learnings: [...learnings, { id: newClientId("learn"), text, captured: false }] });
    setLearningText("");
  };

  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Sessions {attended}/{sessions.length}</p>
        {days.map((day) => (
          <ul key={day || "none"} className="mt-1 space-y-1">
            {sessions.filter((s) => (s.day || "") === day).map((session) => (
              <li key={session.id} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={session.attended}
                  onChange={() => onChange({ learnings, sessions: sessions.map((s) => (s.id === session.id ? { ...s, attended: !s.attended } : s)) })}
                  className="mt-1"
                  aria-label={`Attended ${session.title}`}
                />
                <span className={session.attended ? "text-gray-400 line-through" : "text-gray-800"}>
                  {when(session) && <span className="mr-1 text-xs font-medium text-violet-700">{when(session)}</span>}
                  {session.title}
                </span>
              </li>
            ))}
          </ul>
        ))}
        <div className="mt-2 flex flex-wrap gap-1">
          <input value={sessionTitle} onChange={(e) => setSessionTitle(e.target.value)} placeholder="Session" className="min-w-32 flex-1 rounded border border-gray-200 px-2 py-1 text-xs" />
          <input type="date" value={sessionDay} onChange={(e) => setSessionDay(e.target.value)} className="rounded border border-gray-200 px-2 py-1 text-xs" />
          <input value={sessionStart} onChange={(e) => setSessionStart(e.target.value)} placeholder="09:00" className="w-16 rounded border border-gray-200 px-2 py-1 text-xs" />
          <button type="button" onClick={addSession} className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-700">Add</button>
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Learnings {captured}/{learnings.length}</p>
        <ul className="mt-1 space-y-1">
          {learnings.map((item) => (
            <li key={item.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={item.captured}
                onChange={() => onChange({ sessions, learnings: learnings.map((l) => (l.id === item.id ? { ...l, captured: !l.captured } : l)) })}
                className="mt-1"
                aria-label={`Captured ${item.text}`}
              />
              <span className={item.captured ? "text-gray-400 line-through" : "text-gray-800"}>{item.text}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-1">
          <input value={learningText} onChange={(e) => setLearningText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLearning()} placeholder="Add a learning" className="flex-1 rounded border border-gray-200 px-2 py-1 text-xs" />
          <button type="button" onClick={addLearning} className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-700">Add</button>
        </div>
      </div>
    </div>
  );
}
