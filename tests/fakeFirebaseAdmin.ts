/**
 * In-memory stand-in for src/server/firebase-admin.ts, used by tests/api.test.ts
 * (mapped in via tsconfig.test.json). Implements the Firestore surface the hub
 * uses: doc/collection paths, where (==, in, array-contains), limit, count,
 * batches, FieldValue.increment and serverTimestamp.
 * ID tokens are "fake:<uid>:<email>:<verified 1|0>".
 */
type Data = Record<string, unknown>;
const store = new Map<string, Data>();
let auto = 0;

const keep = (v: unknown) => v && typeof v === "object" && typeof (v as { toDate?: unknown }).toDate === "function";
function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as T;
  if (keep(v)) return v;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T;
  return v;
}

/** Resolve FieldValue sentinels against the current value. */
function applySentinel(current: unknown, v: unknown): unknown {
  if (v && typeof v === "object") {
    const name = v.constructor?.name || "";
    if (name.includes("NumericIncrement")) return (Number(current) || 0) + Number((v as { operand: number }).operand);
    if (name.includes("ServerTimestamp")) return new Date().toISOString();
  }
  return clone(v);
}

function write(path: string, data: Data, merge: boolean) {
  const base = merge ? { ...(store.get(path) || {}) } : {};
  for (const [k, v] of Object.entries(data)) {
    if (merge && v && typeof v === "object" && !Array.isArray(v) && !keep(v) && !(v.constructor?.name || "").includes("Transform") && typeof base[k] === "object" && base[k] && !Array.isArray(base[k])) {
      base[k] = { ...(base[k] as Data), ...clone(v as Data) };
    } else base[k] = applySentinel(base[k], v);
  }
  store.set(path, base);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function snap(path: string): any {
  const data = store.get(path);
  return { id: path.split("/").pop()!, exists: data !== undefined, data: () => (data ? clone(data) : undefined), ref: docRef(path) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function docRef(path: string): any {
  return {
    id: path.split("/").pop()!,
    path,
    collection: (name: string) => collectionRef(`${path}/${name}`),
    get: async () => snap(path),
    set: async (data: Data, opts?: { merge?: boolean }) => write(path, data, !!opts?.merge),
    update: async (patch: Data) => {
      if (!store.has(path)) throw new Error(`No document to update: ${path}`);
      write(path, patch, true);
    },
    delete: async () => void store.delete(path),
  };
}

type Filter = { field: string; op: string; value: unknown };
function readPath(d: Data, field: string): unknown {
  return field.split(".").reduce<unknown>((cur, key) => (cur && typeof cur === "object" ? (cur as Data)[key] : undefined), d);
}

const matches = (d: Data, f: Filter) => {
  const v = readPath(d, f.field);
  if (f.op === "==") return f.value === null ? v === null : v === f.value;
  if (f.op === "in") return (f.value as unknown[]).includes(v);
  if (f.op === "array-contains") return Array.isArray(v) && v.includes(f.value);
  throw new Error(`fake firestore: op ${f.op} not supported`);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectionRef(path: string, filters: Filter[] = [], max = Infinity): any {
  const list = (): any[] =>
    [...store.keys()]
      .filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"))
      .map(snap)
      .filter((s) => filters.every((f) => matches(s.data() as Data, f)))
      .slice(0, max);
  return {
    doc: (id?: string) => docRef(`${path}/${id ?? `auto${++auto}`}`),
    where: (field: string, op: string, value: unknown) => {
      if (op === "in" && (value as unknown[]).length > 30) throw new Error("'in' supports up to 30 values");
      return collectionRef(path, [...filters, { field, op, value }], max);
    },
    limit: (n: number) => collectionRef(path, filters, n),
    count: () => ({ get: async () => ({ data: () => ({ count: list().length }) }) }),
    get: async () => {
      const docs = list();
      return { docs, empty: docs.length === 0, size: docs.length };
    },
  };
}

function batch() {
  const ops: Array<() => Promise<void>> = [];
  return {
    set: (ref: ReturnType<typeof docRef>, data: Data, opts?: { merge?: boolean }) => void ops.push(() => ref.set(data, opts)),
    update: (ref: ReturnType<typeof docRef>, data: Data) => void ops.push(() => ref.update(data)),
    delete: (ref: ReturnType<typeof docRef>) => void ops.push(() => ref.delete()),
    commit: async () => {
      for (const op of ops) await op();
    },
  };
}

export function adminDb() {
  return { collection: (name: string) => collectionRef(name), batch };
}

export function adminAuth() {
  return {
    verifyIdToken: async (token: string) => {
      const [kind, uid, email, verified] = token.split(":");
      if (kind !== "fake" || !uid) throw new Error("bad token");
      return { uid, email, email_verified: verified === "1", name: email.split("@")[0] };
    },
  };
}

export function _store() {
  return store;
}
