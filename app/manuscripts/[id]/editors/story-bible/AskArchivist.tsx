"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { askArchivist, saveArchivistFlag } from "@/app/actions/story-bible";
import type { ArchivistAnswer } from "@/lib/story-bible/ask";

type Asked = { question: string; answer: ArchivistAnswer; cost: number | null; searched: number };

const CONFIDENCE: Record<ArchivistAnswer["confidence"], string> = {
  certain: "Stated in the bible or the books",
  likely: "Worked out from the books",
  not_in_the_books: "The bible and the books do not say",
};

/**
 * Ask the Archivist a continuity question about the series. Answers come only
 * from the story bible and the manuscripts, with quotes. A contradiction can be
 * saved as a continuity flag, which then gets proposed fixes like any other.
 */
export default function AskArchivist({ manuscriptId }: { manuscriptId: string }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Asked[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function ask(e?: React.FormEvent) {
    e?.preventDefault();
    const q = question.trim();
    if (!q) return;
    setMessage("The Archivist is checking the bible and the books…");
    startTransition(async () => {
      const res = await askArchivist(manuscriptId, q);
      if (!res.ok) return setMessage(res.error);
      setHistory((h) => [{ question: q, answer: res.answer, cost: res.cost_usd, searched: res.searched }, ...h]);
      setQuestion("");
      setMessage(null);
    });
  }

  function saveFlag(key: string, c: ArchivistAnswer["contradictions"][number]) {
    startTransition(async () => {
      const res = await saveArchivistFlag(manuscriptId, c);
      if (!res.ok) return setMessage(res.error);
      setSaved((s) => new Set(s).add(key));
      router.refresh();
    });
  }

  return (
    <section className="mt-6 rounded-lg border border-leaf/30 bg-paper p-4">
      <h3 className="font-serif text-lg">Ask the Archivist</h3>
      <p className="mt-1 text-sm text-black/70">
        Ask a continuity question about this series, such as how old a character is in this book or when two
        characters first met. The Archivist answers only from your story bible and your manuscripts, quotes its
        sources, and tells you when the books do not say. Each question costs a few cents.
      </p>
      <form onSubmit={ask} className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="ask-archivist">
          Your question
        </label>
        <input
          id="ask-archivist"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={600}
          placeholder="How old is Sofia in this book?"
          className="min-w-[16rem] flex-1 rounded border border-black/15 bg-paper px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={pending || !question.trim()}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      {message && <p className="mt-2 text-sm" role="status">{message}</p>}

      {history.map((h, i) => (
        <div key={`${i}-${h.question}`} className="mt-5 border-t border-rule pt-4">
          <p className="text-sm font-semibold">{h.question}</p>
          <p className="mt-1 max-w-[70ch] leading-relaxed">{h.answer.answer}</p>
          <p className="mt-1 text-xs text-black/55">
            {CONFIDENCE[h.answer.confidence]}. Searched {h.searched} book{h.searched === 1 ? "" : "s"} and the story bible
            {h.cost != null ? `, about $${h.cost.toFixed(2)}` : ""}.
          </p>
          {h.answer.sources.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {h.answer.sources.map((src, j) => (
                <li key={j} className="border-l-2 border-leaf/50 pl-3">
                  <span className="text-xs text-black/55">
                    {src.kind === "bible" ? "Story bible" : "Manuscript"}: {src.label}
                  </span>
                  <br />“{src.quote}”
                </li>
              ))}
            </ul>
          )}
          {h.answer.contradictions.map((c, j) => {
            const key = `${i}-${j}`;
            return (
              <div key={key} className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
                <p className="font-medium">Possible contradiction: {c.summary}</p>
                <ul className="mt-1 space-y-1">
                  {c.quotes.map((q, k) => (
                    <li key={k}>
                      <span className="text-xs text-black/55">{q.label}:</span> “{q.quote}”
                    </li>
                  ))}
                </ul>
                {saved.has(key) ? (
                  <p className="mt-2 text-xs">Saved as a continuity flag. Use Propose fixes on it below.</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => saveFlag(key, c)}
                    disabled={pending}
                    className="mt-2 rounded border border-black/20 px-3 py-1 text-xs"
                  >
                    Save as a continuity flag
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
