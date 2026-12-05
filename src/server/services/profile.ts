import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, getDoc, newId, nowIso } from "../db";
import { dayInZone, DEFAULT_TIMEZONE, quarterKey } from "@/domain/rules";
import type { Board, Profile } from "@/domain/types";
import type { ProfilePatch } from "@/domain/schemas";

/** Get (or create on first use) the caller's profile. First use also creates Work and Personal boards. */
export async function getProfile(caller: Caller): Promise<Profile> {
  const existing = await getDoc<Profile>("users", caller.uid);
  if (existing) {
    if (!existing.ownerUid) {
      await col("users").doc(caller.uid).set({ ownerUid: caller.uid }, { merge: true });
      existing.ownerUid = caller.uid;
    }
    return existing;
  }

  const now = nowIso();
  const profile: Profile = {
    id: caller.uid,
    ownerUid: caller.uid,
    email: caller.email,
    name: caller.name || caller.email.split("@")[0],
    timezone: DEFAULT_TIMEZONE,
    priorities: [],
    createdAt: now,
    updatedAt: now,
  };
  await col("users").doc(caller.uid).set(clean(profile));

  const hasBoards = !(await col("boards").where("ownerUid", "==", caller.uid).limit(1).get()).empty;
  if (!hasBoards) {
    for (const [name, area] of [["Work", "work"], ["Personal", "personal"]] as const) {
      const id = newId("board");
      const board: Board = {
        id,
        name,
        area,
        quarter: quarterKey(dayInZone(new Date(), DEFAULT_TIMEZONE)),
        columns: [
          { id: newId("col"), name: "To Do" },
          { id: newId("col"), name: "In Progress" },
          { id: newId("col"), name: "Done" },
        ],
        ownerUid: caller.uid,
        ownerId: caller.email,
        owners: [],
        members: [],
        accessEmails: [caller.email],
        createdAt: now,
        updatedAt: now,
      };
      await col("boards").doc(id).set(board);
    }
  }
  return profile;
}

export async function updateProfile(caller: Caller, patch: z.infer<typeof ProfilePatch>): Promise<Profile> {
  requireScope(caller, "write");
  await getProfile(caller);
  await col("users").doc(caller.uid).set(clean({ ...patch, ownerUid: caller.uid, updatedAt: nowIso() }), { merge: true });
  return (await getDoc<Profile>("users", caller.uid))!;
}

export async function timezoneOf(caller: Caller): Promise<string> {
  return (await getProfile(caller)).timezone || DEFAULT_TIMEZONE;
}
