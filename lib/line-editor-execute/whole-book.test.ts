import assert from "node:assert/strict";
import { test } from "node:test";
import { canAffordNextBatch, planChapterBatches } from "./whole-book.ts";

test("planChapterBatches pairs chapters in order and keeps an odd last chapter", () => {
  const batches = planChapterBatches([
    { index: 2, title: "CHAPTER THREE" },
    { index: 0, title: "CHAPTER ONE" },
    { index: 1, title: "CHAPTER TWO" },
  ]);
  assert.deepEqual(batches, [
    { indices: [0, 1], label: "Chapter One to Chapter Two" },
    { indices: [2], label: "Chapter Three" },
  ]);
});

test("31 chapters make 16 batches", () => {
  const chapters = Array.from({ length: 31 }, (_, i) => ({ index: i, title: `CHAPTER ${i + 1}` }));
  assert.equal(planChapterBatches(chapters).length, 16);
});

test("canAffordNextBatch uses the cap first, then the dearest batch seen", () => {
  assert.equal(canAffordNextBatch({ spentUsd: 0, batchCostsUsd: [], budgetUsd: 10, perBatchCapUsd: 2 }), true);
  assert.equal(canAffordNextBatch({ spentUsd: 9, batchCostsUsd: [], budgetUsd: 10, perBatchCapUsd: 2 }), false);
  assert.equal(
    canAffordNextBatch({ spentUsd: 9.2, batchCostsUsd: [0.3, 0.4], budgetUsd: 10, perBatchCapUsd: 2 }),
    true,
  );
  assert.equal(
    canAffordNextBatch({ spentUsd: 9.7, batchCostsUsd: [0.3, 0.4], budgetUsd: 10, perBatchCapUsd: 2 }),
    false,
  );
});

test("prologue and epilogue are listed as chapters", async () => {
  const { listLineEditorChapterHeadings } = await import("@/experts/line-editor/live-hard-cap.ts");
  const text = "Title page\n\nPROLOGUE\n\nIt began.\n\nCHAPTER ONE\n\nText.\n\nEPILOGUE\n\nAfter.";
  assert.deepEqual(
    listLineEditorChapterHeadings(text).map((h) => h.title),
    ["PROLOGUE", "CHAPTER ONE", "EPILOGUE"],
  );
});
