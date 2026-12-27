/**
 * Minimal in-memory stand-in for the supabase-js query builder — enough for unit tests of code that uses
 * from().select/insert/upsert/update/delete + eq/in/order/range/limit/maybeSingle/single and rpc(). NOT a PostgREST
 * emulator: no RLS, no joins. Like PostgREST it caps every select at `maxRows` (db-max-rows, Supabase default 1000)
 * and applies `range()` as offset/limit. Database behaviour is verified separately by `npm run db:validate`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;
type RpcHandler = (args: Record<string, unknown>, db: FakeDb) => { data?: unknown; error?: { code?: string; message: string } | null };

export class FakeDb {
  tables: Record<string, Row[]> = {};
  rpcHandlers: Record<string, RpcHandler> = {};
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  uniqueKeys: Record<string, string[]> = {};
  failNext: { table: string; error: { code?: string; message: string } } | null = null;
  /** PostgREST `db-max-rows`: no select returns more rows than this, whatever the range. */
  maxRows = 1000;
  /** Number of select requests executed (lets tests assert paging / chunking behaviour). */
  selectCalls = 0;
  /** Longest `in()` list seen in one request (URL-length guard tests). */
  maxInListLength = 0;

  rows(table: string): Row[] {
    return (this.tables[table] ??= []);
  }

  client(): SupabaseClient {
    const self = this;
    return {
      from: (table: string) => new FakeQuery(self, table),
      // chainable like PostgREST: a function returning rows can be filtered, ordered and paged
      rpc: (fn: string, args: Record<string, unknown> = {}) => {
        self.rpcCalls.push({ fn, args });
        const h = self.rpcHandlers[fn];
        const r = h ? h(args, self) : { error: fn === "tenant_contacts" ? { code: "PGRST202", message: "function not found" } : { message: `rpc ${fn} not stubbed` } };
        return new FakeQuery(self, `rpc:${fn}`, { data: r.data ?? null, error: r.error ?? null });
      },
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    } as unknown as SupabaseClient;
  }
}

class FakeQuery implements PromiseLike<{ data: unknown; error: unknown; count?: number | null }> {
  private filters: Array<(r: Row) => boolean> = [];
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private mode: "many" | "single" | "maybeSingle" = "many";
  private max: number | null = null;
  private orders: Array<{ col: string; ascending: boolean }> = [];
  private offset = 0;
  private rangeLimit: number | null = null;
  private returning = false;

  constructor(private db: FakeDb, private table: string, private result: { data: unknown; error: unknown } | null = null) {}

  select(_cols?: string) {
    if (this.op !== "select") this.returning = true;
    return this;
  }
  insert(row: Row | Row[]) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  upsert(row: Row | Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert";
    this.payload = row;
    this.upsertOpts = opts;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.payload = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  is(col: string, v: null | boolean) {
    this.filters.push((r) => (r[col] ?? null) === v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.db.maxInListLength = Math.max(this.db.maxInListLength, vs.length);
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  gte(col: string, v: string | number) {
    this.filters.push((r) => (r[col] as string | number) >= v);
    return this;
  }
  lt(col: string, v: string | number) {
    this.filters.push((r) => (r[col] as string | number) < v);
    return this;
  }
  lte(col: string, v: string | number) {
    this.filters.push((r) => (r[col] as string | number) <= v);
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orders.push({ col, ascending: opts.ascending ?? true });
    return this;
  }
  range(from: number, to: number) {
    this.offset = from;
    this.rangeLimit = to - from + 1;
    return this;
  }
  maybeSingle() {
    this.mode = "maybeSingle";
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }

  private shape(rows: Row[]) {
    if (this.mode === "many") return { data: rows, error: null };
    if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows" } };
    if (rows.length === 0) {
      return this.mode === "single"
        ? { data: null, error: { code: "PGRST116", message: "no rows" } }
        : { data: null, error: null };
    }
    return { data: rows[0], error: null };
  }

  private exec() {
    if (this.db.failNext?.table === this.table) {
      const error = this.db.failNext.error;
      this.db.failNext = null;
      return { data: null, error };
    }
    // a function result that is not a list of rows (or an error) is returned as is
    if (this.result && (this.result.error || !Array.isArray(this.result.data))) return this.result;
    const all = this.result ? (this.result.data as Row[]) : this.db.rows(this.table);
    const match = (r: Row) => this.filters.every((f) => f(r));
    if (this.op === "select") {
      this.db.selectCalls++;
      let rows = all.filter(match);
      if (this.orders.length) {
        const cmp = (a: unknown, b: unknown) =>
          a === b ? 0 : a === undefined || a === null ? 1 : b === undefined || b === null ? -1
          : typeof a === "number" && typeof b === "number" ? Math.sign(a - b) : String(a) < String(b) ? -1 : 1;
        rows = [...rows].sort((x, y) => {
          for (const o of this.orders) {
            const c = cmp(x[o.col], y[o.col]);
            if (c) return o.ascending ? c : -c;
          }
          return 0;
        });
      }
      const limit = Math.min(this.rangeLimit ?? Infinity, this.max ?? Infinity, this.db.maxRows);
      rows = rows.slice(this.offset, this.offset + limit);
      return this.shape(rows);
    }
    if (this.op === "update") {
      const rows = all.filter(match);
      for (const r of rows) Object.assign(r, this.payload);
      return this.returning ? this.shape(rows) : { data: null, error: null };
    }
    if (this.op === "delete") {
      const rows = all.filter(match);
      this.db.tables[this.table] = all.filter((r) => !match(r));
      return this.returning ? this.shape(rows) : { data: null, error: null };
    }
    const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
    const out: Row[] = [];
    for (const raw of incoming) {
      const row: Row = { id: `${this.table}-${all.length + 1}`, ...raw };
      const keys = (this.op === "upsert" && this.upsertOpts.onConflict?.split(",")) || this.db.uniqueKeys[this.table];
      const clash = keys ? all.find((r) => keys.every((k) => r[k] === row[k])) : undefined;
      if (clash) {
        if (this.op === "insert") return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (this.upsertOpts.ignoreDuplicates) continue;
        Object.assign(clash, raw);
        out.push(clash);
        continue;
      }
      all.push(row);
      out.push(row);
    }
    return this.returning ? this.shape(out) : { data: null, error: null };
  }

  then<A, B>(resolve?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, reject?: ((e: unknown) => B | PromiseLike<B>) | null) {
    try {
      return Promise.resolve(this.exec()).then(resolve, reject);
    } catch (e) {
      return Promise.reject(e).then(resolve, reject);
    }
  }
}
