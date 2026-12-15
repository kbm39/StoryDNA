import Link from "next/link";
import SectionIntro from "../SectionIntro";
import ScreenAdaptationClient from "./ScreenAdaptationClient";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function ScreenAdaptationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  return (
    <div>
      <SectionIntro title="Screen Adaptation">
        Reads your book the way a showrunner would. First it maps the book into a season: the logline and
        pitch, which chapters become which episode, the main and second plot of each episode, the storylines
        that run across the season, characters to keep, expand or combine, and scenes that are hard to film
        or costly to shoot, each with ways to solve it. Then pick any episode and it writes a full teleplay in
        screenplay format, one act at a time, that you can download as a Word file or a Final Draft file.
        Everything here is a proposal for the screen version; your novel is never changed.
      </SectionIntro>
      <div className="mb-6 rounded-lg border border-rule bg-paper p-4 text-sm">
        <p className="font-semibold">From page to screen</p>
        <p className="mt-1 text-black/70">
          Once your season map is right, turn it into the documents producers ask for. The treatment and pitch deck
          use your season map and confirmed story bible, so all three tell the same story.
        </p>
        <div className="mt-2 flex flex-wrap gap-4">
          <Link href={`/manuscripts/${id}?section=treatment`} className="text-accent underline">
            Write a treatment
          </Link>
          <Link href={`/manuscripts/${id}?section=deck`} className="text-accent underline">
            Build a pitch deck
          </Link>
        </div>
      </div>
      <ScreenAdaptationClient manuscriptId={id} />
    </div>
  );
}
