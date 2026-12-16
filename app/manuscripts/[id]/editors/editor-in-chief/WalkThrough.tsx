"use client";

import { useEffect, useState, useTransition } from "react";
import {
  askAboutWalkthroughCard,
  decideWalkthroughCard,
  walkthroughCard,
} from "@/app/actions/walkthrough.ts";
import type { WalkCard, WalkOption } from "@/lib/editor-in-chief/walkthrough.ts";

const STANCE: Record<WalkCard["verdict"]["stance"], string> = {
  agree: "I agree with the experts",
  partly: "I partly agree",
  disagree: "I disagree",
};

const SEVERITY: Record<WalkCard["problem"]["severity"], string> = {
  critical: "Critical",
  major: "Major",
  minor: "Minor",
  polish: "Polish",
  none: "Not a problem",
};

type Answer = { question: string; reply: string };

/**
 * The revision plan one item at a time: the problem explained, then the plan,
 * then BEFORE and AFTER with lettered options. The author decides; edits wait
 * in the queue until the pass is saved as a new version.
 */
export default function WalkThrough({
  manuscriptId,
  reportId,
  ranks,
  onClose,
}: {
  manuscriptId: string;
  reportId: string;
  ranks: number[];
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const [cards, setCards] = useState<Record<number, WalkCard>>({});
  const [extra, setExtra] = useState<Record<number, WalkOption[]>>({});
  const [answers, setAnswers] = useState<Record<number, Answer[]>>({});
  const [decided, setDecided] = useState<Record<number, string>>({});
  const [question, setQuestion] = useState("");
  const [own, setOwn] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const rank = ranks[i]!;
  const card = cards[rank];

  useEffect(() => {
    if (cards[rank]) return;
    startTransition(async () => {
      const res = await walkthroughCard(manuscriptId, reportId, rank);
      if (!res.ok) return setMessage(res.error);
      setCards((c) => ({ ...c, [rank]: res.card }));
      setMessage(null);
    });
    // Only when the item changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rank]);

  function go(next: number) {
    setQuestion("");
    setOwn("");
    setNote("");
    setMessage(null);
    setI(Math.max(0, Math.min(ranks.length - 1, next)));
  }

  function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!card || !question.trim()) return;
    const q = question.trim();
    setMessage("Thinking about your question...");
    startTransition(async () => {
      const res = await askAboutWalkthroughCard(manuscriptId, reportId, card, q);
      if (!res.ok) return setMessage(res.error);
      setAnswers((a) => ({ ...a, [rank]: [...(a[rank] ?? []), { question: q, reply: res.reply }] }));
      if (res.option) setExtra((x) => ({ ...x, [rank]: [...(x[rank] ?? []), res.option!] }));
      setQuestion("");
      setMessage(null);
    });
  }

  function choose(option: WalkOption | null, ownWording = false) {
    if (!card) return;
    setMessage("Saving your decision...");
    startTransition(async () => {
      const res = await decideWalkthroughCard({ manuscriptId, reportId, card, option, ownWording, note });
      if (!res.ok) return setMessage(res.error);
      const label = !option || !option.before ? "Left as is" : ownWording ? "Your wording" : `Option ${option.id}`;
      setDecided((d) => ({ ...d, [rank]: `${label}${res.queued ? ", edit queued for your next version" : ""}` }));
      setMessage(null);
      if (i < ranks.length - 1) go(i + 1);
    });
  }

  const options = card ? [...card.options.filter((o) => o.before), ...(extra[rank] ?? []), ...card.options.filter((o) => !o.before)] : [];
  const ownBase = card?.options.find((o) => o.recommended && o.before) ?? card?.options.find((o) => o.before);

  return (
    <div className="mt-6 rounded-lg border border-accent/40 bg-paper p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-black/60">
          Item {i + 1} of {ranks.length}
          {decided[rank] ? `. Decided: ${decided[rank]}` : ""}
        </p>
        <div className="flex gap-2 text-sm">
          <button type="button" className="rounded border border-black/20 px-2 py-1 disabled:opacity-40" disabled={i === 0 || pending} onClick={() => go(i - 1)}>
            Back
          </button>
          <button type="button" className="rounded border border-black/20 px-2 py-1 disabled:opacity-40" disabled={i >= ranks.length - 1 || pending} onClick={() => go(i + 1)}>
            Skip for now
          </button>
          <button type="button" className="rounded border border-black/20 px-2 py-1" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {!card && pending && !message && <p className="mt-3 text-sm">Reading the passages and writing up this item...</p>}
      {message && <p className="mt-3 text-sm">{message}</p>}

      {card && (
        <div className="mt-3 space-y-5">
          <h4 className="font-serif text-xl">
            {card.rank}. {card.title}
          </h4>

          <section>
            <p className="font-semibold">
              {STANCE[card.verdict.stance]}.
            </p>
            <p className="mt-1 max-w-[70ch] text-sm leading-relaxed">{card.verdict.why}</p>
          </section>

          <section>
            <h5 className="font-semibold">The problem</h5>
            {card.problem.quote && (
              <blockquote className="mt-1 border-l-2 border-black/20 pl-3 text-sm italic">
                {card.problem.quote}
                {card.problem.paragraph ? <span className="not-italic text-black/55"> (¶{card.problem.paragraph})</span> : null}
              </blockquote>
            )}
            {card.problem.readerStumbles && <p className="mt-2 text-sm"><span className="font-medium">Why a reader stumbles: </span>{card.problem.readerStumbles}</p>}
            {card.problem.conflictsWith && <p className="mt-1 text-sm"><span className="font-medium">What it conflicts with: </span>{card.problem.conflictsWith}</p>}
            <p className="mt-1 text-sm">
              <span className="font-medium">How serious: </span>
              {SEVERITY[card.problem.severity]}
              {card.problem.severityWhy ? `. ${card.problem.severityWhy}` : ""}
            </p>
          </section>

          <section>
            <h5 className="font-semibold">How I plan to solve it</h5>
            {card.plan.approach && <p className="mt-1 text-sm">{card.plan.approach}</p>}
            {card.plan.keeps && <p className="mt-1 text-sm"><span className="font-medium">Keeps: </span>{card.plan.keeps}</p>}
            {card.plan.loses && <p className="mt-1 text-sm"><span className="font-medium">Loses: </span>{card.plan.loses}</p>}
            {card.plan.downstream && <p className="mt-1 text-sm"><span className="font-medium">Later in the book: </span>{card.plan.downstream}</p>}
          </section>

          <section>
            <h5 className="font-semibold">Options</h5>
            <div className="mt-2 space-y-3">
              {options.map((o) => (
                <div key={`${o.id}-${o.label}`} className={`rounded border p-3 text-sm ${o.recommended ? "border-accent" : "border-black/10"}`}>
                  <p className="font-medium">
                    {o.id}. {o.label}
                    {o.recommended && <span className="ml-2 text-accent">(recommended)</span>}
                    {o.newWords && <span className="ml-2 text-black/60">New wording, needs your approval</span>}
                  </p>
                  {o.before && (
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-black/50">Before</p>
                        <p className="whitespace-pre-wrap">{o.before}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-black/50">After</p>
                        <p className="whitespace-pre-wrap">{o.after || <span className="text-black/50">(cut)</span>}</p>
                      </div>
                    </div>
                  )}
                  {o.note && <p className="mt-1 text-black/65">{o.note}</p>}
                  {o.joinWarning && <p className="mt-1 text-amber-800">Check the join: {o.joinWarning}</p>}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => choose(o.before ? o : null)}
                    className="mt-2 rounded bg-accent px-3 py-1 text-white disabled:opacity-50"
                  >
                    Choose {o.id}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {ownBase && (
            <section>
              <h5 className="font-semibold">Your own wording</h5>
              <p className="mt-1 text-xs text-black/55">Replaces: {ownBase.before.slice(0, 160)}{ownBase.before.length > 160 ? "..." : ""}</p>
              <textarea
                className="mt-1 w-full rounded border border-black/15 bg-paper px-2 py-1 text-sm"
                rows={3}
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                placeholder="Type the passage as you want it. Used exactly as written."
              />
              <button
                type="button"
                disabled={pending || !own.trim()}
                onClick={() => choose({ ...ownBase, id: "W", label: "Your wording", after: own.trim(), newWords: true }, true)}
                className="mt-1 rounded border border-black/20 px-3 py-1 text-sm disabled:opacity-50"
              >
                Use my wording
              </button>
            </section>
          )}

          <section>
            <label className="block text-sm">
              <span className="text-xs text-black/60">Your reasoning, saved to the ledger (optional)</span>
              <input
                className="mt-1 w-full rounded border border-black/15 bg-paper px-2 py-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </section>

          <section>
            <h5 className="font-semibold">Ask about this item</h5>
            {(answers[rank] ?? []).map((a, k) => (
              <div key={k} className="mt-2 text-sm">
                <p className="text-black/60">You asked: {a.question}</p>
                <p className="mt-1 whitespace-pre-wrap">{a.reply}</p>
              </div>
            ))}
            <form onSubmit={ask} className="mt-2 flex gap-2">
              <input
                className="flex-1 rounded border border-black/15 bg-paper px-2 py-1 text-sm"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="For example: would it be better if Dalia spoke Russian?"
              />
              <button type="submit" disabled={pending || !question.trim()} className="rounded border border-black/20 px-3 py-1 text-sm disabled:opacity-50">
                Ask
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
