/**
 * Small helpers around supabase-js query results. Reads THROW DataSourceError (server components render an
 * error state); writes return ActionResult instead (see ../mutations).
 */
export class DataSourceError extends Error {
  readonly code: string | undefined;
  constructor(what: string, error: { message?: string; code?: string } | null | undefined) {
    // keep the raw DB message out of user-facing text; it is still available on `cause` for server logs
    super(`Không tải được dữ liệu (${what}).`, { cause: error });
    this.name = "DataSourceError";
    this.code = error?.code;
  }
}

type Res = { data: unknown; error: { message?: string; code?: string } | null };
type CountRes = { count: number | null; error: { message?: string; code?: string } | null };

export async function many<T>(query: PromiseLike<Res>, what: string): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new DataSourceError(what, error);
  return (data ?? []) as T[];
}

/**
 * Rows per page for manyAll(). MUST be ≤ PostgREST `db-max-rows` (Supabase default: 1000) — a page shorter
 * than PAGE_SIZE is read as "no more rows", so a lower server cap would silently truncate again.
 */
export const PAGE_SIZE = 1000;
/** Ids per `in()` filter: 150 uuids ≈ 5.6 KB of query string, well under common URL limits (~8 KB). */
export const IN_CHUNK = 150;
/** Max concurrent chunk requests per manyAllIn() call. */
const IN_PARALLEL = 4;
/** Hard stop against runaway loops: 200 pages × 1000 = 200k rows in one list. */
const MAX_PAGES = 200;

type Rangeable = { range(from: number, to: number): PromiseLike<Res> };

/**
 * Read ALL matching rows, paging with `.range()`. PostgREST caps every response at `db-max-rows`, so a plain
 * select silently returns only the first 1000 rows — wrong lists AND wrong totals computed from them.
 * `build` must return a FRESH query with a deterministic `.order(...)` that ends on a unique column (e.g. `id`),
 * otherwise rows can repeat or go missing between pages.
 */
export async function manyAll<T>(build: () => Rangeable, what: string, pageSize = PAGE_SIZE): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * pageSize;
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw new DataSourceError(what, error);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
  throw new DataSourceError(what, { message: `more than ${MAX_PAGES * pageSize} rows — paginate this list in the UI` });
}

/**
 * manyAll() for `column IN (ids)` with an arbitrarily long id list: de-duplicates, splits into chunks of
 * IN_CHUNK (keeps the request URL short) and pages inside each chunk. Row order across chunks is NOT global —
 * callers that need an order must sort the result.
 */
export async function manyAllIn<T>(
  ids: readonly string[],
  build: (chunk: string[]) => Rangeable,
  what: string,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK) chunks.push(unique.slice(i, i + IN_CHUNK));
  // bounded parallelism: one page view must not fan out into dozens of simultaneous PostgREST requests
  const parts: T[][] = new Array(chunks.length);
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const i = next++;
      parts[i] = await manyAll<T>(() => build(chunks[i] as string[]), what);
    }
  };
  await Promise.all(Array.from({ length: Math.min(IN_PARALLEL, chunks.length) }, worker));
  return parts.flat();
}

export async function maybeOne<T>(query: PromiseLike<Res>, what: string): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new DataSourceError(what, error);
  return (data ?? null) as T | null;
}

export async function countOf(query: PromiseLike<CountRes>, what: string): Promise<number> {
  const { count, error } = await query;
  if (error) throw new DataSourceError(what, error);
  return count ?? 0;
}

export function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
  return new Map(rows.map((r) => [r.id, r]));
}

export function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return out;
}

/** Vietnamese-insensitive search key. */
export function searchKey(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
}

/** "YYYY-MM-DD" (VN business date) → timestamptz lower bound */
export function vnDayStart(date: string): string {
  return `${date}T00:00:00+07:00`;
}

/** Postgres numeric/bigint may arrive as string from some drivers — normalize to number. */
export function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}
