import Link from "next/link";
import { notFound } from "next/navigation";
import { getManuscriptMeta } from "@/lib/reviews";
import ManuscriptSidebar from "../ManuscriptSidebar";
import { buildManuscriptNav, stepMarks } from "../manuscript-nav";
import { loadStepStatus } from "./step-status";

export const dynamic = "force-dynamic";

/** The Editorial Desk: one page per expert, sharing the manuscript sidebar. */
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

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <header className="mb-6">
        <Link
          href={`/manuscripts/${id}`}
          className="text-sm text-black/55 hover:text-accent dark:text-white/55"
        >
          {manuscript.title}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Editorial desk</h1>
      </header>
      <div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="min-w-0">
          <ManuscriptSidebar groups={buildManuscriptNav(id, stepMarks(status))} />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}
