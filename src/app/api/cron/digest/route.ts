/**
 * Daily job at 07:00 UTC. Vercel calls GET with Authorization: Bearer CRON_SECRET.
 * Frequency still decides the day. This plan cannot wake the job at an arbitrary hour.
 */
import { NextResponse } from "next/server";
import { runDueDigests } from "@/server/services/digest";
import { HubError } from "@/server/errors";
import { publicError } from "@/server/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const header = request.headers.get("authorization") || "";
  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const data = await runDueDigests(new Date());
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    const message = e instanceof HubError ? e.message : publicError(e);
    return NextResponse.json({ ok: false, error: message }, { status: e instanceof HubError ? e.status : 500 });
  }
}
