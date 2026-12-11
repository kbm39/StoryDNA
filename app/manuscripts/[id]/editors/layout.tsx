import Link from "next/link";
import { notFound } from "next/navigation";
import { getManuscriptMeta } from "@/lib/reviews";
import { nextEditorialStep } from "../editorial-steps";
import EditorsSidebar, { type EditorNavItem } from "./EditorsSidebar";
import { loadStepStatus } from "./step-status";

export const dynamic = "force-dynamic";

/** The Editorial Desk: one page per expert, with a sidebar to move between them. */
export default async function EditorsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const manuscript = await getManuscriptMeta(id);
  if (!manuscript) notFound();
  const status = await loadStepStatus(id, manuscript.current_version_id ?? null);
  const next = nextEditorialStep(status);
  const mark = (key: string, done: boolean) => (done ? "done" : next === key ? "next" : null);

  const items: EditorNavItem[] = [
    { slug: "", label: "Overview", hint: "Order of work and your chosen edits" },
    {
      slug: "literary-agent",
      label: "1. Literary Agent",
      hint: "Market read; sorts issues to editors",
      status: mark("literary_agent", status.literaryAgentDone),
    },
    {
      slug: "developmental-editor",
      label: "2. Developmental Editor",
      hint: "Structure, pacing, arcs",
      status: mark("developmental_editor", status.developmentalEditorRuns > 0),
    },
    {
      slug: "line-editor",
      label: "3. Line Editor",
      hint: "Sentences, dialogue, cuts",
      status: mark("line_editor", status.lineEditorRuns > 0),
    },
    { slug: "military-expert", label: "Military Expert", hint: "Specialist, as needed" },
    { slug: "librarian", label: "Librarian", hint: "Specialist, as needed" },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <header className="mb-6">
        <Link
          href={`/manuscripts/${id}`}
          className="text-sm text-black/55 hover:text-accent dark:text-white/55"
        >
          &larr; Back to manuscript
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{manuscript.title}</h1>
        <p className="text-sm text-black/55 dark:text-white/55">Editorial desk</p>
      </header>
      <div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="min-w-0">
          <EditorsSidebar manuscriptId={id} items={items} />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}
