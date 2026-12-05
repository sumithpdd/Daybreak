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
import { assertBodySize, limitAnonymous, limitCaller, publicError } from "@/server/guard";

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

function denied(req: Request, e: unknown): Response {
  const status = e instanceof HubError ? e.status : 401;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  };
  if (status === 401) headers["WWW-Authenticate"] = 'Bearer realm="Daybreak Hub", error="invalid_token"';
  if (e instanceof HubError && e.retryAfter) headers["Retry-After"] = String(e.retryAfter);
  return withCors(req, new Response(JSON.stringify({ error: publicError(e) }), { status, headers }));
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return withCors(req, new Response(null, { status: 204 }));
  try {
    assertBodySize(req);
  } catch (e) {
    return denied(req, e);
  }
  let caller;
  try {
    caller = await resolveCaller(req.headers.get("authorization"), "mcp");
    limitCaller(req, caller.uid, "/mcp", req.method);
  } catch (e) {
    if (e instanceof HubError && (e.status === 401 || e.status === 403)) {
      try {
        limitAnonymous(req);
      } catch (limited) {
        return denied(req, limited);
      }
    }
    if (!(e instanceof HubError)) console.error("[api/mcp]", e);
    return denied(req, e);
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createHubMcpServer();
  try {
    await server.connect(transport);
    return withCors(req, await runWithCaller({ ...caller, source: "mcp" }, () => transport.handleRequest(req)));
  } catch (e) {
    if (!(e instanceof HubError)) console.error("[api/mcp]", e);
    return denied(req, e instanceof HubError ? e : new HubError(publicError(e), 500));
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = handle;
