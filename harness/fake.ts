/* Harness only: an in-memory stand-in for the Supabase client (filters eq/neq/in/gte/lte, count/head). */
type Row = Record<string, unknown>;
export const TABLES: Record<string, Row[]> = {};
export const RPCS: Record<string, unknown> = {};

function builder(table: string) {
  let rows = [...(TABLES[table] ?? [])];
  let head = false;
  let count = false;
  let single: "one" | "maybe" | null = null;
  let mutate = false;
  const get = (r: Row, col: string) => r[col];
  const b: Record<string, unknown> = {};
  const self = new Proxy(b, {
    get(_t, prop: string) {
      if (prop === "then") {
        const result = () => {
          if (mutate) return { data: null, error: null };
          if (single === "one" && !rows[0]) return { data: null, error: { message: "not found" } };
          const data = single ? rows[0] ?? null : head ? null : rows;
          return { data, error: null, count: count ? rows.length : null };
        };
        const p = Promise.resolve().then(result);
        return p.then.bind(p);
      }
      if (prop === "select")
        return (_c?: string, o?: { count?: string; head?: boolean }) => {
          if (o?.count) count = true;
          if (o?.head) head = true;
          return self;
        };
      if (prop === "eq") return (c: string, v: unknown) => ((rows = rows.filter((r) => !(c in r) || get(r, c) === v)), self);
      if (prop === "neq") return (c: string, v: unknown) => ((rows = rows.filter((r) => get(r, c) !== v)), self);
      if (prop === "in") return (c: string, v: unknown[]) => ((rows = rows.filter((r) => !(c in r) || v.includes(get(r, c)))), self);
      if (prop === "gte") return (c: string, v: string) => ((rows = rows.filter((r) => !(c in r) || String(get(r, c)) >= v)), self);
      if (prop === "lte") return (c: string, v: string) => ((rows = rows.filter((r) => !(c in r) || String(get(r, c)) <= v)), self);
      if (prop === "is") return (c: string, v: unknown) => ((rows = rows.filter((r) => !(c in r) || (r[c] ?? null) === v)), self);
      if (prop === "gt") return (c: string, v: string) => ((rows = rows.filter((r) => !(c in r) || String(get(r, c)) > v)), self);
      if (prop === "not") return (c: string, op: string, v: unknown) => ((rows = rows.filter((r) => !(c in r) || !(op === "is" ? (r[c] ?? null) === v : r[c] === v))), self);
      if (prop === "single") return () => ((single = "one"), self);
      if (prop === "maybeSingle") return () => ((single = "maybe"), self);
      if (prop === "range") return (a: number, z: number) => ((rows = rows.slice(a, z + 1)), self);
      if (prop === "limit") return (n: number) => ((rows = rows.slice(0, n)), self);
      if (["insert", "update", "delete", "upsert"].includes(prop)) return () => ((mutate = true), self);
      return () => self; // order, not, is, or, ilike, abortSignal…
    },
  });
  return self;
}

export function installFake(client: Record<string, unknown>) {
  client.from = (t: string) => builder(t);
  client.rpc = (name: string, params?: Record<string, unknown>) => {
    const v = RPCS[name];
    const data = typeof v === "function" ? (v as (p?: Record<string, unknown>) => unknown)(params) : v ?? null;
    return Promise.resolve({ data, error: null });
  };
  const ch = { on: () => ch, subscribe: () => ch, unsubscribe: () => Promise.resolve("ok"), send: () => Promise.resolve("ok") };
  client.channel = () => ch;
  client.removeChannel = () => Promise.resolve("ok");
  client.removeAllChannels = () => Promise.resolve([]);
  const storage = { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((x) => ({ path: x, signedUrl: "" })), error: null }), createSignedUrl: async () => ({ data: { signedUrl: "" }, error: null }), upload: async () => ({ data: null, error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) };
  Object.defineProperty(client, "storage", { value: storage, configurable: true });
  const auth = client.auth as Record<string, unknown>;
  auth.getUser = async () => ({ data: { user: { id: "t1" } }, error: null });
  auth.getSession = async () => ({ data: { session: { user: { id: "t1" }, access_token: "x" } }, error: null });
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
}
