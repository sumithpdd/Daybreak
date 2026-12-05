"use client";

// Connect LLMs: create hubmcp_ tokens and copy setup for Claude, Cursor and ChatGPT.

import { useEffect, useState } from "react";
import HubPage, { Card } from "../components/hub/HubPage";
import { useCreateTokenMutation, useFetchTokensQuery, useRevokeTokenMutation } from "@/redux/services/apiSlice";
import { errMsg } from "@/lib/hub/helpers";

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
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
      <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">{children}</pre>
      <div className="absolute right-2 top-2"><Copy text={children} /></div>
    </div>
  );
}

export default function McpPage() {
  const { data: tokens = [] } = useFetchTokensQuery();
  const [createToken, { isLoading }] = useCreateTokenMutation();
  const [revoke] = useRevokeTokenMutation();
  const [label, setLabel] = useState("claude");
  const [write, setWrite] = useState(true);
  const [ttl, setTtl] = useState(90);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("https://your-site");

  useEffect(() => setOrigin(process.env.NEXT_PUBLIC_HUB_PUBLIC_URL || window.location.origin), []);

  const mint = async () => {
    setError("");
    try {
      const t = await createToken({ label: label.trim() || "mcp", scopes: write ? ["read", "write"] : ["read"], ttlDays: ttl }).unwrap();
      setFresh(t.token);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const token = fresh || "hubmcp_PASTE_YOUR_TOKEN";
  const mcpUrl = `${origin}/api/mcp`;
  const config = JSON.stringify({ mcpServers: { "daybreak-hub": { url: mcpUrl, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);

  return (
    <HubPage title="Connect LLMs (MCP and API)">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="1. Create a token">
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label className="flex-1 text-gray-600">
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
              <button onClick={mint} disabled={isLoading} className="rounded-lg bg-blue-500 px-4 py-2 font-medium text-white hover:bg-blue-600 disabled:opacity-60">Create token</button>
            </div>
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            {fresh && (
              <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <p className="mb-2 font-semibold text-amber-800">Copy it now. It won't be shown again.</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all text-xs">{fresh}</code>
                  <Copy text={fresh} />
                </div>
              </div>
            )}
          </Card>

          <Card title="Your tokens">
            {tokens.length === 0 ? (
              <p className="text-sm text-gray-500">No tokens yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100 text-sm">
                {tokens.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <p className="font-medium text-gray-800">{t.label} <span className="text-xs font-normal text-gray-400">{t.scopes.includes("write") ? "read and write" : "read only"}</span></p>
                      <p className="text-xs text-gray-400">
                        Expires {t.expiresAt.slice(0, 10)}{t.lastUsedAt ? ` · last used ${t.lastUsedAt.slice(0, 16).replace("T", " ")}` : " · never used"}
                      </p>
                    </div>
                    <button onClick={() => confirm(`Revoke "${t.label}"? Apps using it stop working.`) && revoke(t.id)} className="text-xs text-red-500 hover:underline">Revoke</button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="2a. Claude, Cursor and other MCP apps">
            <p className="mb-2 text-sm text-gray-600">Remote MCP server URL (use <code>/api/mcp</code>, not <code>/mcp</code>):</p>
            <Code>{mcpUrl}</Code>
            <p className="my-2 text-sm text-gray-600">Header: <code>Authorization: Bearer {fresh ? "<your token>" : "hubmcp_…"}</code>. For Claude Desktop or Cursor, add this to the MCP config and restart:</p>
            <Code>{config}</Code>
            <p className="mt-2 text-xs text-gray-400">Tools include hub_overview, list_tasks, create_task, quick_add_task, create_learning_path, start_timer, check_in_habit and add_daily_note.</p>
          </Card>

          <Card title="2b. ChatGPT (Custom GPT Action)">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
              <li>ChatGPT → Explore GPTs → Create → Configure → <b>Create new action</b>.</li>
              <li>Import from URL:</li>
            </ol>
            <div className="my-2"><Code>{`${origin}/api/v1/openapi.json?profile=gpt`}</Code></div>
            <ol start={3} className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
              <li>Authentication → <b>API Key</b> → Auth type <b>Bearer</b> → paste your token.</li>
              <li>Instructions, for example: “You manage my Daybreak Hub. Tasks have an area (work or personal) and a kind (task, learning or trip). Call getOverview first.”</li>
            </ol>
            <p className="mt-2 text-xs text-gray-400">The full API spec (every endpoint) is at <code>/api/v1/openapi.json</code>.</p>
          </Card>

          <Card title="2c. Scripts and other tools">
            <Code>{`curl -X POST ${origin}/api/v1/tasks \\
  -H "Authorization: Bearer ${fresh ? "<your token>" : "hubmcp_…"}" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Read the MCP spec","area":"personal","kind":"learning"}'`}</Code>
          </Card>
        </div>
      </div>
    </HubPage>
  );
}
