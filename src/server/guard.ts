/**
 * Cheap abuse limits for the API and MCP routes. Each serverless instance
 * keeps its own counters, so this blunts a burst. It does not replace the
 * Vercel firewall, which is what stops a flood spread across many instances.
 */
import { HubError } from "./errors";

const MAX_BODY = 256 * 1024;
const WINDOW_MS = 60_000;

type Bucket = { n: number; reset: number };
const buckets = new Map<string, Bucket>();

function hit(key: string, limit: number, windowMs: number) {
  if (process.env.HUB_RATE_LIMIT === "off") return;
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now >= bucket.reset) {
    bucket = { n: 0, reset: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.n += 1;
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now >= v.reset) buckets.delete(k);
  }
  if (bucket.n > limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.reset - now) / 1000));
    throw new HubError(`Too many requests. Try again in ${retryAfter} seconds.`, 429, retryAfter);
  }
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = (fwd ? fwd.split(",")[0] : req.headers.get("x-real-ip") || "unknown").trim();
  return ip.slice(0, 64) || "unknown";
}

/** Reject a body larger than 256 KB before it is parsed. Image uploads pass a higher cap. */
export function assertBodySize(req: Request, max = MAX_BODY) {
  const len = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(len) && len > max) throw new HubError("Request is too large.", 413);
}

/** Unauthenticated calls and failed sign-ins, per IP. */
export function limitAnonymous(req: Request) {
  hit(`anon:${clientIp(req)}`, 60, WINDOW_MS);
}

/** Signed-in or token calls. AI routes are tighter because they call Gemini. */
export function limitCaller(req: Request, uid: string, path: string, method: string) {
  const ai = path.startsWith("/ai/") || path === "/chat" || path === "/days/summary" || path === "/tasks/quick-add" || path.startsWith("/digest");
  if (ai) hit(`ai:${uid}`, 20, WINDOW_MS);
  if (path === "/tokens" && method === "POST") hit(`mint:${uid}`, 8, 60 * WINDOW_MS);
  if (path === "/mcp") hit(`mcp:${uid}`, 120, WINDOW_MS);
  hit(`uid:${uid}`, 400, WINDOW_MS);
}

export function publicError(e: unknown): string {
  if (e instanceof HubError) return e.message;
  return "Something went wrong";
}
