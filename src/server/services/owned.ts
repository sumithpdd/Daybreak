/**
 * Generic service for personal records owned by one user (OKRs, tags,
 * categories, trips, activities, habits). Each record carries ownerUid.
 */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { clean, col, getDoc, newId, nowIso, queryAll, type HubCollection } from "../db";
import { notFound } from "../errors";

export function ownedService<C extends z.ZodTypeAny, P extends z.ZodTypeAny, T extends { id: string; ownerUid: string }>(
  name: HubCollection,
  prefix: string,
  label: string,
  opts: { sort?: (a: T, b: T) => number; extra?: (caller: Caller) => Record<string, unknown> } = {}
) {
  const own = async (caller: Caller, id: string) => {
    const doc = await getDoc<T>(name, id);
    if (!doc || doc.ownerUid !== caller.uid) throw notFound(label);
    return doc;
  };

  return {
    async list(caller: Caller): Promise<T[]> {
      const items = await queryAll<T>(col(name).where("ownerUid", "==", caller.uid));
      return opts.sort ? items.sort(opts.sort) : items;
    },
    get: own,
    async create(caller: Caller, input: z.infer<C>): Promise<T> {
      requireScope(caller, "write");
      const now = nowIso();
      const id = newId(prefix);
      const doc = clean({ ...(input as object), ...(opts.extra?.(caller) || {}), id, ownerUid: caller.uid, createdAt: now, updatedAt: now }) as unknown as T;
      await col(name).doc(id).set(doc);
      return doc;
    },
    async update(caller: Caller, id: string, patch: z.infer<P>): Promise<T> {
      requireScope(caller, "write");
      const current = await own(caller, id);
      const next = clean({ ...current, ...(patch as object), id, ownerUid: caller.uid, updatedAt: nowIso() }) as T;
      await col(name).doc(id).set(next);
      return next;
    },
    async remove(caller: Caller, id: string) {
      requireScope(caller, "write");
      await own(caller, id);
      await col(name).doc(id).delete();
      return { deleted: true };
    },
  };
}
