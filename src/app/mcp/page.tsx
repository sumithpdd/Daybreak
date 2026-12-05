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

const MCP_INSTRUCTIONS = `You manage my Daybreak Hub. Use the tools. Do not invent tasks, progress, or duplicates.

Start with review_tasks and list_goals.
Tasks have an area (work or personal) and a kind (task, learning, or trip). Put goalId on a task when it belongs to a goal.
A goal is achieved when every linked task is complete. One task is enough if it is the only task on that goal. Several tasks means all of them. When list_goals shows 100 percent, set the goal status to done with update_goal.
Brainstorm with me before creating tasks. Create them only after I agree.
Close a task with complete_task. Ask me before delete_task, and only with confirm true.
If review_tasks shows a duplicate title, say so before adding another task.`;

const GPT_INSTRUCTIONS = `You manage my Daybreak Hub. Use the actions. Do not invent tasks, progress, or duplicates.

Start with getReview and listGoals.
Tasks have an area (work or personal) and a kind (task, learning, or trip). Set goalId when a task belongs to a goal.
A goal is achieved when every linked task is complete. One task is enough if it is the only task on that goal. Several tasks means all of them. When listGoals shows 100 percent, call updateGoal with status done.
Brainstorm with me before creating tasks. Create them only after I agree.
Close a task with completeTask. Do not delete a task unless I ask.`;

const PROMPTS = [
  "What is open, which titles are duplicates, and which goals are not finished?",
  "Help me brainstorm tasks for this goal. Do not save any until I say yes.",
  "Close the task I name, then tell me if its goal is achieved.",
  "What is blocking the open tasks, and which ones belong together?",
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
        Create a token here, then paste it into the assistant. The token can list tasks and goals, spot duplicate titles, brainstorm and create tasks, close a task, and see when a goal is achieved. Turn on &quot;Can add and change&quot; or it can only read.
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
              <li key={p} className="flex items-start justify-between gap-3 text-sm text-gray-800">
                <span>{p}</span>
                <Copy text={p} />
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-gray-500">
            A read-only token can answer the first and last prompt. Creating and closing tasks needs a token that can add and change.
          </p>
        </Card>
      </div>
    </HubPage>
  );
}
