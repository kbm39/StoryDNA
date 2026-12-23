import assert from "node:assert/strict";
import { test } from "node:test";
import { allRows, PAGE_ROWS } from "./all-rows.ts";

const table = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
/** Like the database: never more than 1,000 rows in one answer. */
const server = (rows: Array<{ id: number }>, calls: number[] = []) => async (from: number, to: number) => {
  calls.push(from);
  return { data: rows.slice(from, Math.min(to + 1, from + PAGE_ROWS)), error: null };
};

for (const n of [0, 1, 999, 1000, 1001, 2000, 5321]) {
  test(`reads all ${n} rows once each`, async () => {
    const { data, error } = await allRows<{ id: number }>(server(table(n)));
    assert.equal(error, null);
    assert.deepEqual(data.map((r) => r.id), table(n).map((r) => r.id));
  });
}

test("an error on a later page is reported, never a partial list", async () => {
  const rows = table(1500);
  const res = await allRows(async (from, to) =>
    from ? { data: null, error: { message: "timeout" } } : server(rows)(from, to),
  );
  assert.equal(res.error?.message, "timeout");
  assert.equal(res.data.length, 0);
});
