/**
 * Hosted MCP endpoint (Streamable HTTP) for Claude, Cursor, ChatGPT and others.
 * URL: https://<site>/api/mcp   Auth: Authorization: Bearer hubmcp_…
 * Stateless (works on Vercel): a fresh server and transport per request.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createHubMcpServer } from "../../../../packages/hub-mcp/src/createServer";
import { runWithCaller } from "../../../../packages/hub-mcp/src/requestContext";
import { resolveCaller } from "@/server/auth";
import { HubError } from "@/server/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  return {
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, mcp-session-id, Last-Event-ID, mcp-protocol-version, Accept",
    "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
    "Access-Control-Max-Age": "86400",
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { "Access-Control-Allow-Origin": "*" }),
  };
}

function withCors(req: Request, res: Response): Response {
  const out = new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
  for (const [k, v] of Object.entries(cors(req))) out.headers.set(k, v);
  return out;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return withCors(req, new Response(null, { status: 204 }));
  let caller;
  try {
    caller = await resolveCaller(req.headers.get("authorization"), "mcp");
  } catch (e) {
    const status = e instanceof HubError ? e.status : 401;
    return withCors(
      req,
      new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unauthorized" }), {
        status,
        headers: { "Content-Type": "application/json", "WWW-Authenticate": 'Bearer realm="Daybreak Hub", error="invalid_token"' },
      })
    );
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createHubMcpServer();
  try {
    await server.connect(transport);
    return withCors(req, await runWithCaller({ ...caller, source: "mcp" }, () => transport.handleRequest(req)));
  } catch (e) {
    console.error("[api/mcp]", e);
    return withCors(req, new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), { status: 500, headers: { "Content-Type": "application/json" } }));
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = handle;
