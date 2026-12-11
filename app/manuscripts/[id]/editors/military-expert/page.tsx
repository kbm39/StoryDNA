import ExecuteMilitaryExpertPanel from "../../ExecuteMilitaryExpertPanel";
import SectionIntro from "../SectionIntro";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function MilitaryExpertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div>
      <SectionIntro title="Military Expert">
        A specialist for military procedure, weapons, tactics and rank. Run it when the Literary Agent
        or the Developmental Editor flags something in this area.
      </SectionIntro>
      <ExecuteMilitaryExpertPanel manuscriptId={id} />
    </div>
  );
}
