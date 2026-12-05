import { AsyncLocalStorage } from "node:async_hooks";
import type { Caller } from "@/server/auth";

const storage = new AsyncLocalStorage<Caller>();

export function runWithCaller<T>(caller: Caller, fn: () => Promise<T>): Promise<T> {
  return storage.run(caller, fn);
}

export function getCaller(): Caller {
  const caller = storage.getStore();
  if (!caller) throw new Error("MCP caller context missing");
  return caller;
}
