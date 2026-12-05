/**
 * REST router for /api/v1/*. Endpoints are declared in src/server/api/endpoints.ts.
 * Auth: Authorization: Bearer <Firebase ID token | hubmcp_ token>.
 * Responses: { ok: true, data } or { ok: false, error }.
 */
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { endpoints } from "@/server/api/endpoints";
import { matchPath, openApi, type Method } from "@/server/api/registry";
import { requireScope, resolveCaller } from "@/server/auth";
import { HubError } from "@/server/errors";
import { assertBodySize, limitAnonymous, limitCaller, publicError } from "@/server/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (body: unknown, status = 200, retryAfter?: number) =>
  NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });

function fail(e: unknown) {
  if (e instanceof HubError) return json({ ok: false, error: e.message }, e.status, e.retryAfter);
  return json({ ok: false, error: publicError(e) }, 500);
}

async function handle(request: Request, method: Method, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const subPath = "/" + path.join("/");
  const url = new URL(request.url);

  try {
    const imageUpload = method === "POST" && /\/images$/.test(subPath);
    assertBodySize(request, imageUpload ? 3 * 1024 * 1024 : 256 * 1024);
  } catch (e) {
    return fail(e);
  }

  // Public, unauthenticated: the OpenAPI spec (used to set up ChatGPT Actions).
  if (method === "GET" && subPath === "/openapi.json") {
    try {
      limitAnonymous(request);
    } catch (e) {
      return fail(e);
    }
    const site = (process.env.HUB_PUBLIC_URL || url.origin).replace(/\/$/, "");
    return json(openApi(endpoints, site, url.searchParams.get("profile") === "gpt" ? "gpt" : "full"));
  }

  let params: Record<string, string> | null = null;
  const endpoint = endpoints.find((e) => e.method === method && (params = matchPath(e.path, subPath)));
  if (!endpoint || !params) {
    const allowed = endpoints.filter((e) => matchPath(e.path, subPath)).map((e) => e.method);
    return json({ ok: false, error: allowed.length ? `Use ${allowed.join(", ")}` : `No endpoint ${method} ${subPath}` }, allowed.length ? 405 : 404);
  }

  try {
    const source = request.headers.get("x-hub-client") === "web" ? "app" : "api";
    const caller = await resolveCaller(request.headers.get("authorization"), source);
    limitCaller(request, caller.uid, subPath, method);
    requireScope(caller, endpoint.scope);
    const query = endpoint.query ? endpoint.query.parse(Object.fromEntries(url.searchParams)) : undefined;
    const body = endpoint.body ? endpoint.body.parse(await request.json().catch(() => ({}))) : undefined;
    const data = await endpoint.handler({ caller, params, query, body });
    return json({ ok: true, data: data ?? null }, endpoint.status || 200);
  } catch (e) {
    if (e instanceof ZodError) {
      const issue = e.issues[0];
      return json({ ok: false, error: `Invalid input${issue?.path.length ? ` at ${issue.path.join(".")}` : ""}: ${issue?.message}` }, 400);
    }
    if (!(e instanceof HubError)) console.error(`[api] ${method} ${subPath}`, e);
    else if (e.status === 401 || e.status === 403) {
      try {
        limitAnonymous(request);
      } catch (limited) {
        return fail(limited);
      }
    }
    return fail(e);
  }
}

type Ctx = { params: Promise<{ path: string[] }> };
export const GET = (r: Request, c: Ctx) => handle(r, "GET", c);
export const POST = (r: Request, c: Ctx) => handle(r, "POST", c);
export const PATCH = (r: Request, c: Ctx) => handle(r, "PATCH", c);
export const PUT = (r: Request, c: Ctx) => handle(r, "PUT", c);
export const DELETE = (r: Request, c: Ctx) => handle(r, "DELETE", c);
