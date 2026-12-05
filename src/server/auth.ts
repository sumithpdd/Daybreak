/**
 * Who is calling. Every REST route, MCP call and chat request resolves a Caller
 * first; services take the Caller and enforce access themselves.
 *
 * Accepted credentials (Authorization: Bearer …):
 *  - a Firebase ID token from the web app (scopes read + write), or
 *  - an opaque `hubmcp_…` access token minted on /mcp (scopes chosen at mint),
 *    used by Claude, Cursor, ChatGPT Actions and scripts.
 *
 * Access is limited to HUB_ALLOWED_EMAILS (comma-separated). Add people there
 * when you share boards with them.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminAuth } from "@/server/firebase-admin";
import { col, nowIso } from "./db";
import { forbidden, unauthorized } from "./errors";

export type Scope = "read" | "write";

export interface Caller {
  uid: string;
  email: string;
  name?: string;
  scopes: Scope[];
  via: "session" | "token";
  /** Recorded on tasks created through this caller. */
  source: "app" | "mcp" | "api" | "chat";
}

export const TOKEN_PREFIX = "hubmcp_";

export function allowedEmails(): string[] {
  return (process.env.HUB_ALLOWED_EMAILS || process.env.OWNER_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function assertAllowed(email: string) {
  const list = allowedEmails();
  if (!list.includes(email.toLowerCase())) throw forbidden("This account isn't allowed to use Daybreak Hub (HUB_ALLOWED_EMAILS).");
}

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Avoid a Firestore write on every API call from a busy LLM session. */
const tokenTouch = new Map<string, number>();
function touchToken(id: string, ref: { update: (data: Record<string, unknown>) => Promise<unknown> }) {
  const now = Date.now();
  const prev = tokenTouch.get(id) || 0;
  if (now - prev < 5 * 60_000) return;
  tokenTouch.set(id, now);
  void ref.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch(() => {});
}

export async function resolveCaller(authorization: string | null | undefined, source: Caller["source"] = "api"): Promise<Caller> {
  const raw = (authorization || "").trim();
  const token = raw.startsWith("Bearer ") ? raw.slice(7).trim() : raw;
  if (!token) throw unauthorized("Missing Authorization: Bearer <Firebase ID token or hubmcp_ token>");

  if (token.startsWith(TOKEN_PREFIX)) {
    const snap = await col("accessTokens").where("tokenHash", "==", sha256(token)).limit(1).get();
    const doc = snap.docs[0];
    if (!doc) throw unauthorized("Unknown access token. Create a new one on /mcp.");
    const t = doc.data();
    if (t.revoked) throw unauthorized("This access token was revoked.");
    if (t.expiresAt?.toDate && t.expiresAt.toDate().getTime() < Date.now()) throw unauthorized("This access token has expired.");
    assertAllowed(t.email);
    touchToken(doc.id, doc.ref);
    const scopes = (t.scopes as Scope[]).includes("write") ? (["read", "write"] as Scope[]) : (["read"] as Scope[]);
    return { uid: t.uid, email: t.email, scopes, via: "token", source: source === "app" ? "api" : source };
  }

  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token);
  } catch {
    throw unauthorized("Invalid or expired sign-in. Refresh the page.");
  }
  const email = (decoded.email || "").toLowerCase();
  if (!email || !decoded.email_verified) throw forbidden("A verified Google account is required.");
  assertAllowed(email);
  return { uid: decoded.uid, email, name: decoded.name, scopes: ["read", "write"], via: "session", source };
}

export function requireScope(caller: Caller, scope: Scope) {
  if (!caller.scopes.includes(scope)) throw forbidden(`This token lacks the "${scope}" scope. Create a read/write token on /mcp.`);
}

// ── Access tokens ─────────────────────────────────────────────────────────────

export interface TokenMeta {
  id: string;
  label: string;
  scopes: Scope[];
  createdAt: string;
  expiresAt: string;
  lastUsedAt?: string;
  revoked: boolean;
}

const iso = (v: unknown) => (v && typeof v === "object" && "toDate" in v ? (v as Timestamp).toDate().toISOString() : (v as string) || "");

export async function mintToken(caller: Caller, label: string, scopes: Scope[], ttlDays: number) {
  if (caller.via !== "session") throw forbidden("Sign in on the site to create tokens.");
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
  const ref = col("accessTokens").doc();
  await ref.set({
    tokenHash: sha256(token),
    uid: caller.uid,
    ownerUid: caller.uid,
    email: caller.email,
    label: label || "mcp",
    scopes: scopes.includes("write") ? ["read", "write"] : ["read"],
    createdAt: nowIso(),
    expiresAt: Timestamp.fromDate(expiresAt),
    revoked: false,
  });
  return { id: ref.id, token, label, scopes, expiresAt: expiresAt.toISOString() };
}

export async function listTokens(caller: Caller): Promise<TokenMeta[]> {
  const snap = await col("accessTokens").where("uid", "==", caller.uid).get();
  return snap.docs
    .map((d) => {
      const t = d.data();
      return { id: d.id, label: t.label, scopes: t.scopes, createdAt: iso(t.createdAt), expiresAt: iso(t.expiresAt), lastUsedAt: t.lastUsedAt ? iso(t.lastUsedAt) : undefined, revoked: !!t.revoked };
    })
    .filter((t) => !t.revoked)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function revokeToken(caller: Caller, id: string) {
  if (caller.via !== "session") throw forbidden("Sign in on the site to revoke tokens.");
  const ref = col("accessTokens").doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.uid !== caller.uid) throw forbidden();
  await ref.update({ revoked: true, revokedAt: nowIso() });
  return { revoked: true };
}
