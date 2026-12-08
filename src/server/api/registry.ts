/**
 * REST endpoint registry. Each endpoint is declared once (method, path,
 * scope, Zod schemas, handler) and drives:
 *   - the /api/v1/[...path] router,
 *   - the OpenAPI spec at /api/v1/openapi.json (ChatGPT Actions, other tools).
 * Handlers only call services; no Firestore or business rules here.
 */
import "server-only";
import { z } from "zod";
import type { Caller, Scope } from "../auth";

export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface Endpoint<Q extends z.ZodTypeAny = z.ZodTypeAny, B extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string; // OpenAPI operationId
  method: Method;
  path: string; // e.g. /tasks/{id}
  scope: Scope;
  tag: string;
  summary: string;
  description?: string;
  query?: Q;
  body?: B;
  status?: number;
  /** Include in the compact spec for ChatGPT Actions (?profile=gpt). */
  gpt?: boolean;
  handler: (ctx: { caller: Caller; params: Record<string, string>; query: z.infer<Q>; body: z.infer<B> }) => Promise<unknown>;
}

export function ep<Q extends z.ZodTypeAny = z.ZodTypeAny, B extends z.ZodTypeAny = z.ZodTypeAny>(e: Endpoint<Q, B>): Endpoint {
  return e as unknown as Endpoint;
}

/** Match a request path against an endpoint path like /tasks/{id}. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const a = path.split("/").filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith("{")) params[p[i].slice(1, -1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

// ── OpenAPI ──────────────────────────────────────────────────────────────────

function schema(s: z.ZodTypeAny, io: "input" | "output" = "input") {
  const json = z.toJSONSchema(s, { io, unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

export function openApi(endpoints: Endpoint[], baseUrl: string, profile: "full" | "gpt" = "full") {
  const list = profile === "gpt" ? endpoints.filter((e) => e.gpt) : endpoints;
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of list) {
    const params = [...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    if (e.query) {
      const q = schema(e.query) as { properties?: Record<string, { description?: string }>; required?: string[] };
      for (const [name, s] of Object.entries(q.properties || {})) {
        params.push({ name, in: "query", required: (q.required || []).includes(name), schema: s as { type: string }, ...(s.description ? { description: s.description } : {}) } as never);
      }
    }
    (paths[e.path] ||= {})[e.method.toLowerCase()] = {
      operationId: e.id,
      summary: e.summary,
      ...(e.description ? { description: e.description } : {}),
      tags: [e.tag],
      ...(params.length ? { parameters: params } : {}),
      ...(e.body ? { requestBody: { required: true, content: { "application/json": { schema: schema(e.body) } } } } : {}),
      responses: {
        [String(e.status || 200)]: {
          description: "OK",
          content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean" }, data: {} } } } },
        },
        "4XX": { description: "Error", content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean" }, error: { type: "string" } } } } } },
      },
      "x-scope": e.scope,
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Daybreak Hub API",
      version: "1.0.0",
      description:
        "Tasks, goals, learning paths, OKRs, habits and time. Iwoot and DevFest London / GDG London volunteering are personal, not work. Google I/O Connect Berlin 2026 is a completed personal trip. Leave it done unless the user asks to reopen it. A learning path has ordered steps (stage, notes, due date, goalId, okrId). pathOrder is the order, not the due date. The path goal field is a sentence. Goal records are separate and finish when every linked task is done. Call listLearningPaths and listGoals for a path or study question, and listOKRs before setting okrId. Set okrId only when an existing objective matches. Do not invent hours, spend, progress, or official OKRs. Kind is task, learning, trip, or event. Event sessions and learnings are checklist items. Do not mark a step done unless the user says the evidence exists. Authenticate with `Authorization: Bearer hubmcp_…` (create a token on /mcp).",
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: {} },
    security: [{ bearer: [] }],
    paths,
  };
}
