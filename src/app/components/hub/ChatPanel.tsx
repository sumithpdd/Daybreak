"use client";

// Floating Gemini assistant. Sends the conversation to /api/v1/chat, where
// Gemini uses the same tools as the MCP server (tasks, learning paths, timer,
// habits, daily log) on your behalf.

import { useEffect, useRef, useState } from "react";
import { useChatMutation } from "@/redux/services/apiSlice";
import { useSession } from "@/lib/session";
import { errMsg } from "@/lib/hub/helpers";

type Msg = { role: "user" | "assistant"; content: string; actions?: { tool: string; ok: boolean; error?: string }[] };

const STORE = "hub.chat.v1";
const SUGGESTIONS = [
  "What's on today?",
  "Add a work task: send Aggreko deck to James by Friday",
  "Create a learning path for Next.js 16 with 5 steps",
  "Start a timer on Deep work",
  "What did I get done yesterday?",
];

export default function ChatPanel() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [send, { isLoading }] = useChatMutation();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setMessages(JSON.parse(sessionStorage.getItem(STORE) || "[]"));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-40)));
    } catch {}
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  if (!session) return null;

  const submit = async (text = input) => {
    const content = text.trim();
    if (!content || isLoading) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    try {
      const r = await send({ messages: next.slice(-20).map(({ role, content }) => ({ role, content })) }).unwrap();
      setMessages([...next, { role: "assistant", content: r.reply, actions: r.actions }]);
    } catch (e) {
      setMessages([...next, { role: "assistant", content: `Sorry, that failed: ${errMsg(e)}` }]);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(!open)}
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-blue-500 text-2xl text-white shadow-lg hover:bg-blue-600"
        title="Ask the hub assistant"
      >
        {open ? "✕" : "✨"}
      </button>
      {open && (
        <div className="fixed bottom-24 right-5 z-50 flex h-[min(620px,75vh)] w-[min(420px,92vw)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-800 shadow-2xl">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <p className="font-semibold">Hub assistant</p>
            <button onClick={() => setMessages([])} className="text-xs text-gray-400 hover:text-gray-700">Clear</button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-gray-500">Ask about your day, or tell me what to add. I can create tasks, learning paths, start timers and check in habits.</p>
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => submit(s)} className="block w-full rounded-lg border border-gray-200 px-3 py-2 text-left text-gray-700 hover:bg-gray-50">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === "user" ? "bg-blue-500 text-white" : "bg-gray-100"}`}>
                  {m.content}
                  {!!m.actions?.length && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {m.actions.map((a, j) => (
                        <span key={j} className={`rounded-full px-2 py-0.5 text-[11px] ${a.ok ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`} title={a.error}>
                          {a.ok ? "✓" : "✕"} {a.tool.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isLoading && <p className="text-gray-400">Thinking…</p>}
            <div ref={endRef} />
          </div>
          <div className="flex gap-2 border-t border-gray-100 p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Ask or tell me what to add…"
              className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
            <button onClick={() => submit()} disabled={isLoading} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">Send</button>
          </div>
        </div>
      )}
    </>
  );
}
