import ExecuteLibrarianPanel from "../../ExecuteLibrarianPanel";
import SectionIntro from "../SectionIntro";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LibrarianPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div>
      <SectionIntro title="Librarian">
        A specialist for factual accuracy: places, history, institutions and details a reader could
        check. Run it when a finding needs research.
      </SectionIntro>
      <ExecuteLibrarianPanel manuscriptId={id} />
    </div>
  );
}
