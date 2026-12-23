/**
 * Read every row of a query, however many there are.
 *
 * The database returns at most 1,000 rows per request and does not say when it
 * left some out. A series story bible, with its decisions ledger, grows past
 * that, so anything that reads bible entries must page. The query must have a
 * stable order that ends in a unique column (id), or rows can repeat or go
 * missing between pages.
 */
export const PAGE_ROWS = 1000;

export type PageResult = { data: unknown[] | null; error: { message: string } | null };

export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + PAGE_ROWS - 1);
    // A partial bible is worse than an error: it would read as "no such ruling".
    if (error) return { data: [], error };
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_ROWS) return { data: out, error: null };
  }
}
