"use client";

// Connect page: mint a hubmcp_ token and the steps for Copilot, Claude and ChatGPT.

import { useEffect, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import { useCreateTokenMutation, useFetchTokensQuery, useRevokeTokenMutation } from "@/redux/services/apiSlice";
import { errMsg } from "@/lib/hub/helpers";

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-200"
    >
      {done ? "Copied" : label}
    </button>
  );
}

function Code({ children }: { children: string }) {
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 pr-16 text-xs leading-relaxed text-gray-100">{children}</pre>
      <div className="absolute right-2 top-2">
        <Copy text={children} />
      </div>
    </div>
  );
}

const MCP_INSTRUCTIONS = `You manage my Daybreak Hub. Use the tools. Do not invent tasks, hours, spend, progress, duplicates, or official OKRs.
Kind is task, learning, trip, or event. Event sessions and learnings live in checklistItems (role session or learning). Tick completed. Do not create a second list. list_tags includes how many tasks use each tag.
Work is a job, a client, or a colleague. Iwoot is a personal app I am building. DevFest London and GDG London are personal volunteering, not work.
Google I/O Connect Berlin 2026 is a completed personal trip. I enjoyed it and learned a lot. Leave it done unless I ask to reopen it.

A learning path is ordered steps. pathOrder is the order, not the due date. The path's goal field is a sentence. Goal records are separate, and a step points at one with goalId. progress.total counts steps and resources together, so it can be higher than the step list. stepsTotal is the step count. A step due after the target date is a continuation, not a closeout requirement.
For a path, course, or study question, call list_learning_paths and list_goals. Call list_okrs when the question is about OKRs. Set okrId only when an existing objective matches. Leave it empty when nothing matches.
Do not mark a step done unless I say the evidence exists. complete_task closes a step. update_task changes a step (notes, due date, stage, goal, OKR). update_learning_path changes the path sentence, description, target date, status, or resources.
A goal is achieved when every linked task is complete. When list_goals shows 100 percent, set the goal status to done with update_goal.
Brainstorm with me before creating tasks. Create them only after I agree.
Ask me before delete_task, and only with confirm true. If review_tasks shows a duplicate title, say so before adding another task.`;

const GPT_INSTRUCTIONS = `You manage my Daybreak Hub. Use the actions. Do not invent tasks, hours, spend, progress, duplicates, or official OKRs.
Kind is task, learning, trip, or event. Event sessions and learnings live in checklistItems (role session or learning). Tick completed. Do not create a second list. list_tags includes how many tasks use each tag.
Work is a job, a client, or a colleague. Iwoot is a personal app I am building. DevFest London and GDG London are personal volunteering, not work.
Google I/O Connect Berlin 2026 is a completed personal trip. I enjoyed it and learned a lot. Leave it done unless I ask to reopen it.

A learning path is ordered steps. pathOrder is the order, not the due date. The path's goal field is a sentence. Goal records are separate, and a step points at one with goalId. progress.total counts steps and resources together, so it can be higher than the step list. stepsTotal is the step count. A step due after the target date is a continuation, not a closeout requirement.
For a path, course, or study question, call listLearningPaths and listGoals. Call listOKRs when the question is about OKRs. Set okrId only when an existing objective matches. Leave it empty when nothing matches.
Do not mark a step done unless I say the evidence exists. completeTask closes a step. updateTask changes a step (notes, due date, stage, goal, OKR). updateLearningPath changes the path sentence, description, target date, status, or resources.
A goal is achieved when every linked task is complete. When listGoals shows 100 percent, call updateGoal with status done.
Brainstorm with me before creating tasks. Create them only after I agree. Do not delete a task unless I ask.`;

const PROMPTS = [
  { when: "Read a path", text: "What is left on my learning path, which goal each step belongs to, and which OKRs are actually linked?" },
  { when: "Update a step", text: "Add a note to the step I name. Do not mark it done." },
  { when: "Review open work", text: "What is open, which titles are duplicates, and which goals are not finished?" },
  { when: "Close a step", text: "The evidence I name exists. Mark that step done, then tell me if its goal is achieved." },
];

export default function McpPage() {
  const { data: tokens = [] } = useFetchTokensQuery();
  const [createToken, { isLoading }] = useCreateTokenMutation();
  const [revoke] = useRevokeTokenMutation();
  const [label, setLabel] = useState("claude");
  const [write, setWrite] = useState(true);
  const [ttl, setTtl] = useState(90);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin.replace(/\/$/, "")), []);

  const mint = async () => {
    setError("");
    try {
      const t = await createToken({ label: label.trim() || "mcp", scopes: write ? ["read", "write"] : ["read"], ttlDays: ttl }).unwrap();
      setFresh(t.token);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const shown = fresh || "hubmcp_PASTE_YOUR_TOKEN";
  const mcpUrl = `${origin}/api/mcp`;
  const gptUrl = `${origin}/api/v1/openapi.json?profile=gpt`;
  const copilot = JSON.stringify(
    {
      servers: {
        "daybreak-hub": {
          type: "http",
          url: mcpUrl,
          headers: { Authorization: `Bearer ${shown}` },
        },
      },
    },
    null,
    2
  );
  const claudeDesktop = JSON.stringify(
    {
      mcpServers: {
        "daybreak-hub": {
          url: mcpUrl,
          headers: { Authorization: `Bearer ${shown}` },
        },
      },
    },
    null,
    2
  );

  return (
    <HubPage title="Connect Copilot, Claude and ChatGPT">
      <p className="mb-6 max-w-3xl text-sm text-gray-600">
        Create a token here, then paste it into the assistant. The token can read and update learning paths, steps, goals, and OKRs, spot duplicate titles, and close a task when you say the evidence exists. Turn on &quot;Can add and change&quot; or it can only read. Claude and Copilot receive the path rules from the server. ChatGPT needs the instructions pasted below.
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="1. Create a token">
          <div className="mb-3 flex flex-wrap gap-2">
            {["copilot", "claude", "chatgpt"].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setLabel(name)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${label === name ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-700"}`}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label className="min-w-40 flex-1 text-gray-600">
              Label
              <input value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2" />
            </label>
            <label className="text-gray-600">
              Expires after
              <select value={ttl} onChange={(e) => setTtl(Number(e.target.value))} className="mt-1 block rounded-lg border border-gray-200 px-3 py-2">
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
                <option value={365}>1 year</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pb-2 text-gray-600">
              <input type="checkbox" checked={write} onChange={(e) => setWrite(e.target.checked)} /> Can add and change
            </label>
            <button onClick={mint} disabled={isLoading} className="rounded-lg bg-blue-500 px-4 py-2 font-medium text-white hover:bg-blue-600 disabled:opacity-60">
              Create token
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          {fresh && (
            <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="mb-2 font-semibold text-amber-800">Copy it now. It is shown once.</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all text-xs">{fresh}</code>
                <Copy text={fresh} />
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-gray-500">The snippets below use this token after you create one. Until then they show a placeholder.</p>
        </Card>

        <Card title="Your tokens">
          {tokens.length === 0 ? (
            <p className="text-sm text-gray-500">No tokens yet. Create one for each app you connect, so you can revoke one without stopping the others.</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium text-gray-800">
                      {t.label} <span className="text-xs font-normal text-gray-400">{t.scopes.includes("write") ? "read and write" : "read only"}</span>
                    </p>
                    <p className="text-xs text-gray-400">
                      Expires {t.expiresAt.slice(0, 10)}
                      {t.lastUsedAt ? ` · last used ${t.lastUsedAt.slice(0, 16).replace("T", " ")}` : " · never used"}
                    </p>
                  </div>
                  <button type="button" onClick={() => confirm(`Revoke "${t.label}"? That app stops working.`) && revoke(t.id)} className="text-xs text-red-500 hover:underline">
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="2. GitHub Copilot">
          <ol className="mb-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>In VS Code, open the Command Palette and run <b>MCP: Add Server</b>.</li>
            <li>Choose <b>HTTP</b>.</li>
            <li>Server URL:</li>
          </ol>
          <Code>{mcpUrl}</Code>
          <ol start={4} className="my-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Name it <b>daybreak-hub</b> and save it to your user settings.</li>
            <li>Open the <b>mcp.json</b> file VS Code created and set the header. Copilot Chat, Agent mode, will then see the tools.</li>
          </ol>
          <Code>{copilot}</Code>
        </Card>

        <Card title="3. Claude">
          <p className="mb-2 text-sm font-medium text-gray-800">claude.ai, Cowork, or the Claude app</p>
          <ol className="mb-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Settings, then Connectors, then <b>Add custom connector</b>.</li>
            <li>Name it Daybreak Hub. Server URL:</li>
          </ol>
          <Code>{mcpUrl}</Code>
          <ol start={3} className="my-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Sign-in method: <b>API key</b>.</li>
            <li>Send as <b>Authorization: Bearer</b>. Paste the token only. Claude adds the word Bearer.</li>
            <li>Add the connector, then start a chat and allow the Daybreak tools.</li>
          </ol>
          <p className="mb-2 text-sm font-medium text-gray-800">Claude Desktop config file</p>
          <p className="mb-2 text-sm text-gray-600">If you edit <code>claude_desktop_config.json</code> instead, use this and restart Claude.</p>
          <Code>{claudeDesktop}</Code>
        </Card>

        <Card title="4. ChatGPT">
          <p className="mb-3 text-sm text-gray-700">
            ChatGPT&apos;s own connectors expect OAuth, which this hub does not offer. Use a Custom GPT Action with the token. Custom GPTs are scheduled to retire on 11 December 2026. The same token keeps working in Copilot and Claude after that.
          </p>
          <ol className="mb-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>ChatGPT, Explore GPTs, Create, then Configure.</li>
            <li>Create new action. Import from URL:</li>
          </ol>
          <Code>{gptUrl}</Code>
          <ol start={3} className="my-3 list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Authentication: <b>API Key</b>, type <b>Bearer</b>. Paste the token only, without the word Bearer.</li>
            <li>Paste the ChatGPT instructions below into the GPT instructions.</li>
            <li>Save it for yourself and try a prompt in the preview. Allow the action the first time.</li>
          </ol>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Instructions to paste">
          <p className="mb-2 text-sm text-gray-600">Copilot and Claude. Paste this into the custom instructions or the first message.</p>
          <Code>{MCP_INSTRUCTIONS}</Code>
          <p className="mb-2 mt-4 text-sm text-gray-600">ChatGPT Custom GPT instructions.</p>
          <Code>{GPT_INSTRUCTIONS}</Code>
        </Card>
        <Card title="Try these">
          <ul className="space-y-3">
            {PROMPTS.map((p) => (
              <li key={p.text} className="flex items-start justify-between gap-3 text-sm text-gray-800">
                <span>
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-400">{p.when}</span>
                  {p.text}
                </span>
                <Copy text={p.text} />
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-gray-500">
            Reading a path or reviewing open work works with a read-only token. Adding a note or closing a step needs Can add and change.
          </p>
        </Card>
      </div>

      <Card title="FAQ" className="mt-6">
        <div className="divide-y divide-gray-100">
          <Faq q="How do I connect Claude?" open>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Create a token above with the label claude and leave Can add and change on. Copy it. It is shown once.</li>
              <li>In Claude, open Settings, then Connectors, then Add custom connector.</li>
              <li>Name it Daybreak Hub. Paste this server URL: <Url>{mcpUrl}</Url></li>
              <li>Sign-in method: API key. Send as Authorization: Bearer. Paste the token only. Claude adds the word Bearer.</li>
              <li>Start a chat and allow the Daybreak tools when Claude asks.</li>
            </ol>
            <p className="mt-2">Claude receives the learning-path rules from the server. You can still paste the Copilot and Claude instructions above into the first message.</p>
          </Faq>
          <Faq q="How do I connect ChatGPT?" open>
            <p>ChatGPT connectors expect OAuth, which this hub does not offer. Use a Custom GPT Action. Custom GPTs are scheduled to retire on 11 December 2026. The same token keeps working in Claude and Copilot after that.</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Create a token above with the label chatgpt. Copy it.</li>
              <li>In ChatGPT: Explore GPTs, Create, Configure, then Create new action.</li>
              <li>Import from this URL: <Url>{gptUrl}</Url></li>
              <li>Authentication: API Key, type Bearer. Paste the token only, without the word Bearer.</li>
              <li>Paste the ChatGPT instructions above into the GPT instructions. Save it for yourself.</li>
              <li>In the preview, allow the action the first time, then try a prompt.</li>
            </ol>
          </Faq>
          <Faq q="How do I connect GitHub Copilot?">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Create a token with the label copilot.</li>
              <li>In VS Code, open the Command Palette and run MCP: Add Server. Choose HTTP.</li>
              <li>Use this server URL: <Url>{mcpUrl}</Url></li>
              <li>Name it daybreak-hub. Open the mcp.json file VS Code created and set the Authorization header to Bearer plus the full token. The snippet in the Copilot card is ready to copy after you create the token.</li>
              <li>Use Copilot Chat in Agent mode so it can call the tools.</li>
            </ol>
          </Faq>
          <Faq q="What should I ask?">
            <ul className="space-y-2">
              {PROMPTS.map((p) => (
                <li key={p.text}>
                  <span className="font-medium text-gray-800">{p.when}. </span>
                  {p.text}
                  <span className="ml-2 inline-block align-middle"><Copy text={p.text} /></span>
                </li>
              ))}
            </ul>
            <p className="mt-2">Name the step in your own words. The assistant looks up the path, the goals, and the OKRs. It does not guess that a step is finished.</p>
          </Faq>
          <Faq q="It says it cannot see my tasks. What is wrong?">
            <ul className="list-disc space-y-1 pl-5">
              <li>Create the token on this page while you are signed in. A placeholder in the snippet is not a real token.</li>
              <li>Claude and ChatGPT: paste the token only. Copilot: the header must be the word Bearer, a space, then the token.</li>
              <li>Allow the tools or the action the first time the app asks.</li>
              <li>If you revoked the token, or it expired, create a new one. The old value never works again.</li>
            </ul>
          </Faq>
          <Faq q="Will it mark a learning step done, or invent an OKR?">
            <p>No. Asking what is left does not close a step. It marks a step done only after you say the evidence exists, such as the test runs or the notes you want recorded. It links an OKR only when one you already have matches the words. Otherwise it leaves the OKR empty. It does not invent hours, spend, or official work OKRs.</p>
          </Faq>
          <Faq q="What is the difference between read only and Can add and change?">
            <p>Read only can answer the path and review prompts. Adding a note, creating a task, and closing a step need Can add and change. Use one token per app so you can revoke one without stopping the others. A token is shown once. If you lose it, revoke it and create another.</p>
          </Faq>
        </div>
      </Card>
    </HubPage>
  );
}

function Faq({ q, open, children }: { q: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="group py-3" open={open}>
      <summary className="cursor-pointer text-sm font-medium text-gray-800 marker:text-gray-400">{q}</summary>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-gray-600">{children}</div>
    </details>
  );
}

function Url({ children }: { children: string }) {
  return <code className="break-all rounded bg-gray-100 px-1 py-0.5 text-xs text-gray-800">{children || "Open this page to see the URL"}</code>;
}
