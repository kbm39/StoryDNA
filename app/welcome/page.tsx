import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Galleywright: a publishing house for your manuscript",
  description:
    "Galleywright gives your novel a team of specialist editors and an Editor-in-Chief who turns their notes into one revision plan. You decide every change.",
};

/* All sample prose on this page is invented for illustration. */

function Pencil({ children }: { children: React.ReactNode }) {
  return <span className="font-serif italic text-accent">{children}</span>;
}

/** The hero image: a manuscript page marked up in blue pencil by two experts. */
function MarkedPage() {
  return (
    <figure className="relative">
      <div className="rounded-sm border border-rule bg-paper px-6 py-8 shadow-[0_1px_0_#e3e6ea,0_12px_32px_-12px_rgba(27,31,36,0.18)] sm:py-10 sm:pl-10 sm:pr-64">
        <p className="mb-5 text-center font-serif text-xs tracking-wide text-muted">Chapter Seven</p>
        <div className="space-y-4 font-serif text-[15px] leading-7 text-foreground sm:text-base sm:leading-8">
          <p>
            Reyes kept her palm flat on the car door. The window was down an inch, and the air coming out of it smelled of
            gun oil and cheap pine.{" "}
            <span className="text-black/40 line-through decoration-accent decoration-2">
              She felt a cold wave of dread wash over her entire body.
            </span>
          </p>
          <p>
            &ldquo;Step out of the vehicle,&rdquo; she said.{" "}
            <span className="rounded-sm bg-accent/10 underline decoration-accent decoration-wavy underline-offset-4">
              Then she opened the trunk.
            </span>
          </p>
          <p>
            The driver did not move. He looked at the badge, then at her hands, then at the empty road behind her, counting
            what she did not have.
          </p>
        </div>
      </div>
      <aside className="mt-4 space-y-3 sm:absolute sm:right-4 sm:top-20 sm:mt-0 sm:w-52 sm:border-l sm:border-dashed sm:border-accent/30 sm:pl-4">
        <div className="rounded-md border border-accent/30 bg-paper p-3 text-xs shadow-sm">
          <p className="font-semibold text-accent">Line Editor</p>
          <p className="mt-1 text-black/70">
            The gun oil already did this work. Cut the line that names the feeling.
          </p>
        </div>
        <div className="rounded-md border border-accent/30 bg-paper p-3 text-xs shadow-sm">
          <p className="font-semibold text-accent">US Law Enforcement</p>
          <p className="mt-1 text-black/70">
            A trunk search needs probable cause. Two ways to give her one, below.
          </p>
        </div>
      </aside>
      <figcaption className="sr-only">
        A manuscript page with two editors&rsquo; notes in the margin: the Line Editor suggests cutting a line, and the US
        Law Enforcement expert flags a search without probable cause.
      </figcaption>
    </figure>
  );
}

function ScreenFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-rule bg-paper shadow-[0_10px_30px_-18px_rgba(27,31,36,0.35)]">
      <div className="border-b border-rule bg-background px-4 py-2 text-xs text-muted">{label}</div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

function FindingScreen() {
  return (
    <ScreenFrame label="US Law Enforcement, chapter seven">
      <p className="text-sm font-semibold">A trunk search with no legal grounds</p>
      <blockquote className="mt-2 border-l-2 border-accent/40 pl-3 font-serif text-sm italic text-black/70">
        &ldquo;Step out of the vehicle,&rdquo; she said. Then she opened the trunk.
      </blockquote>
      <p className="mt-2 text-sm text-black/70">
        A detective needs probable cause, a concrete reason to believe evidence is inside, before searching a trunk. As
        written, a defense lawyer would get the gun thrown out, and readers who know procedure will notice.
      </p>
      <ul className="mt-3 space-y-2 text-sm">
        <li className="rounded border border-rule p-2">
          <span className="font-medium">Option A.</span> She sees a shell casing on the back seat, then opens the trunk.
        </li>
        <li className="rounded border border-accent bg-accent/5 p-2">
          <span className="font-medium">Option B.</span> She asks to search; he says no. She calls for a warrant and
          spends the hour learning what he is afraid of.
          <span className="ml-2 rounded bg-accent px-1.5 py-0.5 text-xs text-white">Chosen</span>
        </li>
        <li className="rounded border border-rule p-2 text-black/60">Keep my version. It is a story choice.</li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded border border-rule px-2 py-1">Edit this fix</span>
        <span className="rounded border border-rule px-2 py-1">Work it out with the editor</span>
        <span className="rounded border border-rule px-2 py-1">Defer</span>
      </div>
    </ScreenFrame>
  );
}

function PlanScreen() {
  return (
    <ScreenFrame label="Editor-in-Chief: revision plan">
      <p className="text-xs text-muted">Goal for this pass: getting ready for agents</p>
      <div className="mt-3 space-y-4 text-sm">
        <div>
          <p className="font-semibold">Story</p>
          <p className="mt-1 text-black/75">
            Chapters eleven to fourteen lose speed after the midpoint. Three experts flagged the same stretch from
            different angles; fixing it first may change the scenes below.
          </p>
        </div>
        <div>
          <p className="font-semibold">Where the experts disagree</p>
          <p className="mt-1 text-black/75">
            The Line Editor would cut Reyes&rsquo;s fragment &ldquo;Not here. Not him.&rdquo; The Romance Expert says it
            carries the beat. <Pencil>Recommendation: keep it.</Pencil> It is dialogue, and your story bible lists
            fragments as her voice.
          </p>
        </div>
        <div>
          <p className="font-semibold">Sentences</p>
          <p className="mt-1 text-black/75">
            61 line fixes, grouped by chapter. 14 of them sit in scenes the story fix may rewrite, so they are marked{" "}
            <span className="rounded bg-background px-1.5 py-0.5 text-xs">Wait</span>.
          </p>
        </div>
      </div>
    </ScreenFrame>
  );
}

function RedlineScreen() {
  return (
    <ScreenFrame label="Your drafts: version 4 with tracked changes">
      <p className="font-serif text-[15px] leading-7">
        The driver did not move.{" "}
        <span className="text-red-700 line-through">He just sat there completely still and</span>{" "}
        <span className="text-accent underline underline-offset-2">He</span> looked at the badge, then at her hands, then
        at the empty road behind her
        <span className="text-red-700 line-through">, and she realized he was</span>
        <span className="text-accent underline underline-offset-2">,</span> counting what she did not have.
      </p>
      <div className="mt-4 grid gap-2 text-xs text-muted sm:grid-cols-2">
        <p className="rounded border border-rule p-2">Opens in Word. Accept or reject each change yourself.</p>
        <p className="rounded border border-rule p-2">Your italics and formatting stay as you set them.</p>
      </div>
    </ScreenFrame>
  );
}

function BibleScreen() {
  return (
    <ScreenFrame label="Story bible: characters">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Dana Reyes</p>
          <p className="text-sm text-black/70">Detective, homicide. First appears in chapter one.</p>
        </div>
        <span className="shrink-0 rounded bg-accent/10 px-2 py-0.5 text-xs text-accent">Confirmed by you</span>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Eyes</dt>
        <dd>Gray (chapter one)</dd>
        <dt className="text-muted">Partner</dt>
        <dd>Sam Okafor, until chapter nine</dd>
        <dt className="text-muted">Voice</dt>
        <dd>Short sentences under stress; never swears in front of witnesses</dd>
      </dl>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
        Continuity flag: chapter fifteen gives her eyes as brown.
      </p>
    </ScreenFrame>
  );
}

const MASTHEAD: Array<{ name: string; reads: string }> = [
  { name: "Editor-in-Chief", reads: "Recommends which experts your book needs, then weighs everything they say into one plan." },
  { name: "Literary Agent", reads: "Reads like an agent deciding whether to ask for the full manuscript." },
  { name: "Developmental Editor", reads: "Structure, pacing, stakes and character arcs across the whole book." },
  { name: "Line Editor", reads: "Sentence by sentence: rhythm, clarity, repetition, the line that names a feeling." },
  { name: "Humanizer", reads: "Finds prose that sounds machine-made or over-polished, and gives it back its voice." },
  { name: "Archivist", reads: "Builds your story bible and flags every fact that changes between chapters." },
  { name: "Military Expert", reads: "Ranks, units, weapons, tactics and how soldiers really talk." },
  { name: "US Law Enforcement", reads: "Police, FBI and other agencies: warrants, jurisdiction, evidence and procedure." },
  { name: "Medical Expert", reads: "Injuries, treatment and recovery that a doctor or medic would believe." },
  { name: "Librarian", reads: "Facts, dates, places and history that need checking." },
  { name: "Romance Expert", reads: "Chemistry, tension and the choreography of intimate scenes, at your heat level." },
  { name: "Screen Adaptation", reads: "Maps your book into a season of television and drafts teleplays." },
];

const STEPS: Array<{ title: string; body: string }> = [
  { title: "Upload your Word file", body: "Your manuscript stays private to your account." },
  {
    title: "Tell the Editor-in-Chief your goal",
    body: "A general read, agent submissions, self-publishing or a check of your latest revision. It recommends the right experts in the right order.",
  },
  {
    title: "The experts read",
    body: "The whole book, or only the chapters you choose. Run them as you write, chapter by chapter, or all at once.",
  },
  {
    title: "Get one revision plan",
    body: "Big story problems first, then scenes, then sentences, with every expert's original fixes kept word for word.",
  },
  { title: "Choose what to change", body: "Pick an option, write your own, defer it or say no. Nothing changes without you." },
  {
    title: "Save a new draft",
    body: "Your edits are applied in your own Word file, with a redline that shows every change. Earlier drafts are always kept.",
  },
];

export default function WelcomePage() {
  return (
    <main className="flex-1">
      <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:pb-24 lg:pt-20">
        <div>
          <h1 className="text-4xl leading-[1.08] sm:text-5xl lg:text-[3.6rem]">
            A publishing house for your manuscript.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-black/75">
            Galleywright gives your novel a team of specialist editors. An Editor-in-Chief weighs their notes into one
            revision plan, and you decide every change.
          </p>
          <p className="mt-4 max-w-xl text-black/65">
            It is built for novelists revising a full manuscript: thriller, romance, historical, literary. It is not a
            drafting tool, and it never rewrites your book behind your back.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/login"
              className="rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              Sign in
            </Link>
            <a href="#what-you-see" className="text-sm text-accent underline underline-offset-4">
              See what you get
            </a>
          </div>
        </div>
        <div>
          <MarkedPage />
        </div>
      </section>

      <section className="border-y border-rule bg-paper">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="max-w-2xl text-3xl">Experts read. The Editor-in-Chief weighs. You decide.</h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            <div>
              <h3 className="text-xl">The experts</h3>
              <p className="mt-2 text-black/70">
                Each one reads for a single craft or field, the way a publishing house sends a manuscript to different
                readers. Every problem comes with your exact words quoted, why it matters, and one or two ways to fix it.
              </p>
            </div>
            <div>
              <h3 className="text-xl">The Editor-in-Chief</h3>
              <p className="mt-2 text-black/70">
                Merges duplicate notes, settles disagreements by evidence and by whose specialty it is, and puts the work
                in the order an editor would: story before scenes, scenes before sentences.
              </p>
            </div>
            <div>
              <h3 className="text-xl">You</h3>
              <p className="mt-2 text-black/70">
                Every fix is a proposal, never a decision. You choose an option, write your own, or keep your version,
                and Galleywright remembers what you decided so the same note does not come back.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="what-you-see" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="max-w-2xl text-3xl">What you will see</h2>
        <p className="mt-3 max-w-2xl text-black/70">
          These are the screens you work in. The book and characters shown are made up for this page.
        </p>

        <div className="mt-12 grid items-start gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div className="lg:pt-6">
            <h3 className="text-2xl">Every note comes with choices</h3>
            <p className="mt-3 text-black/70">
              An expert quotes the passage, explains the problem in plain words, and offers rewrites you can use as they
              are, edit, or talk through with the editor. Picking one adds it to your list of chosen edits.
            </p>
          </div>
          <FindingScreen />
        </div>

        <div className="mt-16 grid items-start gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div className="order-2 lg:order-1">
            <PlanScreen />
          </div>
          <div className="order-1 lg:order-2 lg:pt-6">
            <h3 className="text-2xl">One plan instead of five hundred notes</h3>
            <p className="mt-3 text-black/70">
              The Editor-in-Chief reads every expert&rsquo;s report and gives you a single ranked plan, aimed at your goal
              for this pass. Where experts disagree, it says so, recommends a call, and tells you why. It also holds back
              sentence polish in scenes that a bigger fix may cut.
            </p>
          </div>
        </div>

        <div className="mt-16 grid items-start gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div className="lg:pt-6">
            <h3 className="text-2xl">Your Word file, with every change marked</h3>
            <p className="mt-3 text-black/70">
              When you are ready, Galleywright applies your chosen edits to your own Word file and saves it as a new
              draft. Each draft comes with a redline, a copy where every change shows as a Word tracked change, so you
              can review it line by line.
            </p>
          </div>
          <RedlineScreen />
        </div>

        <div className="mt-16 grid items-start gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div className="order-2 lg:order-1">
            <BibleScreen />
          </div>
          <div className="order-1 lg:order-2 lg:pt-6">
            <h3 className="text-2xl">A story bible that keeps you consistent</h3>
            <p className="mt-3 text-black/70">
              A story bible is the record of your characters, places, timeline and the rules of your world. The Archivist
              builds it from your pages, you confirm what is true, and every expert checks against it. It also carries
              across a series.
            </p>
          </div>
        </div>
      </section>

      <section className="border-y border-rule bg-paper">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl">What sets it apart</h2>
          <div className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
            <div>
              <h3 className="text-xl">Specialists, not one generic reader</h3>
              <p className="mt-2 text-black/70">
                Grammar checkers work sentence by sentence, and drafting assistants help you write new pages. Galleywright
                reads the way an editorial house does, with experts in the real worlds your story touches: the military,
                police and FBI procedure, medicine, history and romance.
              </p>
            </div>
            <div>
              <h3 className="text-xl">Your voice stays yours</h3>
              <p className="mt-2 text-black/70">
                Your story bible and your past decisions travel with every read, so the experts respect your style rules
                and stop raising what you have already settled. The Humanizer looks for prose that has lost your voice.
              </p>
            </div>
            <div>
              <h3 className="text-xl">Edit as you write</h3>
              <p className="mt-2 text-black/70">
                Run any expert on the whole book or on a single new chapter. Revise, then have it read that chapter again
                on your current draft.
              </p>
            </div>
            <div>
              <h3 className="text-xl">Nothing is lost</h3>
              <p className="mt-2 text-black/70">
                Every draft is kept with a note of what changed. Each expert&rsquo;s original wording is preserved under the
                plan, and the same passage is never edited twice by accident.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="text-3xl">The masthead</h2>
            <p className="mt-3 text-black/70">
              A masthead is the list of a publication&rsquo;s editors. These are yours. The Editor-in-Chief recommends
              which ones your book needs, so you only run the readers that matter for it.
            </p>
          </div>
          <dl className="divide-y divide-rule border-y border-rule">
            {MASTHEAD.map((m) => (
              <div key={m.name} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className="font-serif text-lg">{m.name}</dt>
                <dd className="text-black/70">{m.reads}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="border-t border-rule bg-paper">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl">From upload to new draft</h2>
          <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="font-serif text-3xl leading-none text-accent">{i + 1}</span>
                <div>
                  <h3 className="text-lg">{s.title}</h3>
                  <p className="mt-1 text-black/70">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-3xl">Galleywright is open by invitation</h2>
          <p className="mt-3 text-black/70">
            We are working with a small group of novelists while the house takes shape. If you have an invitation link,
            use it to create your account. If you already have one, sign in.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-block rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Sign in
          </Link>
        </div>
      </section>

      <footer className="border-t border-rule">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-muted sm:px-6">
          Galleywright is a P&amp;K Publications project.
        </div>
      </footer>
    </main>
  );
}
