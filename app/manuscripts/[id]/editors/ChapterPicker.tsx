"use client";

export type PickerChapter = { index: number; title: string };

function titleCase(s: string): string {
  return s.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Lets the author run an expert on the whole book or on any chapters they pick,
 * so the book can be edited as it is written. `value` is null for the whole book
 * and a list of chapter numbers (0-based) for a chosen set.
 */
export default function ChapterPicker({
  chapters,
  value,
  onChange,
  disabled,
  readIndices,
  wholeLabel = "Whole book",
}: {
  chapters: PickerChapter[];
  value: number[] | null;
  onChange: (next: number[] | null) => void;
  disabled?: boolean;
  /** Chapters this expert has already read, marked so the author can see what is new. */
  readIndices?: ReadonlySet<number>;
  wholeLabel?: string;
}) {
  if (chapters.length === 0) {
    return (
      <p className="text-xs text-black/55">
        No chapter headings were found, so the expert reads the manuscript as one piece.
      </p>
    );
  }
  const picked = new Set(value ?? []);
  const toggle = (i: number) => {
    const next = new Set(picked);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    onChange([...next].sort((a, b) => a - b));
  };
  const unread = chapters.filter((c) => !readIndices?.has(c.index)).map((c) => c.index);

  return (
    <fieldset className="text-sm" disabled={disabled}>
      <legend className="text-xs text-black/60">What to read</legend>
      <div className="mt-1 flex flex-wrap gap-4">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={value === null} onChange={() => onChange(null)} />
          {wholeLabel}
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={value !== null} onChange={() => onChange(value ?? [])} />
          Chapters I choose
        </label>
      </div>
      {value !== null && (
        <div className="mt-2 rounded border border-black/10 p-2">
          <div className="mb-2 flex flex-wrap gap-3 text-xs">
            <button type="button" className="underline" onClick={() => onChange(chapters.map((c) => c.index))}>
              Select all
            </button>
            <button type="button" className="underline" onClick={() => onChange([])}>
              Clear
            </button>
            {readIndices && readIndices.size > 0 && unread.length > 0 && (
              <button type="button" className="underline" onClick={() => onChange(unread)}>
                Only chapters not yet read ({unread.length})
              </button>
            )}
          </div>
          <ul className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
            {chapters.map((c) => (
              <li key={c.index}>
                <label className="flex items-start gap-1.5">
                  <input type="checkbox" className="mt-1" checked={picked.has(c.index)} onChange={() => toggle(c.index)} />
                  <span>
                    {titleCase(c.title)}
                    {readIndices?.has(c.index) && <span className="ml-1 text-xs text-black/45">(read before)</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-black/55">
            {picked.size === 0
              ? "Tick the chapters you want read. Chapters read before are read again on your current draft."
              : `${picked.size} chosen. Chapters read before are read again on your current draft.`}
          </p>
        </div>
      )}
    </fieldset>
  );
}
