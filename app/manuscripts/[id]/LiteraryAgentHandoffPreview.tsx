import type { LiteraryAgentHandoffPlan, RoutedHandoffItem } from "@/lib/literary-agent-handoff";

function Bucket({
  title,
  subtitle,
  items,
  emptyLabel,
}: {
  title: string;
  subtitle: string;
  items: RoutedHandoffItem[];
  emptyLabel: string;
}) {
  return (
    <div className="rounded-xl border border-black/10 bg-paper p-4 shadow-sm dark:border-white/15 dark:bg-white/5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold">{title}</h4>
        <span className="text-xs text-black/45 dark:text-white/45">
          {items.length} item{items.length === 1 ? "" : "s"}
        </span>
      </div>
      <p className="mb-3 text-xs text-black/55 dark:text-white/55">{subtitle}</p>
      {items.length === 0 ? (
        <p className="text-xs italic text-black/45 dark:text-white/45">{emptyLabel}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.issue_id}
              className="rounded-md border border-black/10 bg-black/[.02] p-3 text-xs dark:border-white/10 dark:bg-white/[.03]"
            >
              <div className="mb-1 flex flex-wrap gap-1.5">
                {item.severity && (
                  <span className="rounded bg-black/[.06] px-1.5 py-0.5 text-[11px] dark:bg-white/10">
                    {item.severity}
                  </span>
                )}
                {item.area && (
                  <span className="rounded bg-black/[.06] px-1.5 py-0.5 text-[11px] dark:bg-white/10">
                    {item.area}
                  </span>
                )}
                {item.source_section && (
                  <span className="text-[11px] text-black/45 dark:text-white/45">
                    {item.source_section}
                  </span>
                )}
              </div>
              <p className="font-medium text-sm text-black/85 dark:text-white/85">{item.text}</p>
              {item.candidates.length > 0 && (
                <p className="mt-1 text-[11px] text-black/50 dark:text-white/50">
                  {item.candidates.length} linked candidate
                  {item.candidates.length === 1 ? "" : "s"}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Read-only preview of Literary Agent Call C issues routed to Developmental / Line Editors.
 * Does not launch those experts — use Expert Team Execute panels.
 */
export default function LiteraryAgentHandoffPreview({
  plan,
}: {
  plan: LiteraryAgentHandoffPlan;
}) {
  return (
    <div className="mt-8">
      <h3 className="text-lg font-semibold">Expert handoff preview</h3>
      <p className="mb-1 mt-1 text-sm text-black/55 dark:text-white/55">
        How this Literary Agent review routes to Developmental and Line Editors. Read-only intake —
        run those experts from Expert Team Execute panels (not Run Literary Agent).
      </p>
      <p className="mb-4 text-xs text-black/45 dark:text-white/45">
        {plan.memo_recommendation && plan.memo_recommendation !== "UNKNOWN"
          ? <>Memo decision: <span className="font-medium">{plan.memo_recommendation}</span>{" · "}</>
          : null}
        Dev {plan.summary.developmental_count} · Line {plan.summary.line_count} · Kept by
        Literary Agent {plan.summary.retained_count}
        {plan.summary.unrouted_count > 0 ? ` · Unrouted ${plan.summary.unrouted_count}` : ""}
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <Bucket
          title="Developmental Editor"
          subtitle="Available · structure, pacing, character, opening/middle/ending · Execute Expert"
          items={plan.developmental.items}
          emptyLabel="No developmental items routed from this review."
        />
        <Bucket
          title="Line Editor"
          subtitle="Available · prose, dialogue, suggested cuts · Execute Expert"
          items={plan.line.items}
          emptyLabel="No line-edit items routed from this review."
        />
      </div>

      {plan.retained_by_literary_agent.items.length > 0 && (
        <div className="mt-4">
          <Bucket
            title="Retained by Literary Agent"
            subtitle="Commercial / market items stay with acquisitions judgment"
            items={plan.retained_by_literary_agent.items}
            emptyLabel=""
          />
        </div>
      )}
    </div>
  );
}
