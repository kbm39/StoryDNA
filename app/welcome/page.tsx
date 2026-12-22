import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Galleywright: a publishing house for your manuscript",
  description:
    "Galleywright gives your novel a team of specialist editors and an Editor-in-Chief who turns their notes into one revision plan. You decide every change.",
};

/* Every example on this page is real Galleywright output on K.B. Martin's novella
   Not Bad for a Tuesday, lightly shortened. Manuscript text is quoted as written. */

function Pencil({ children }: { children: React.ReactNode }) {
  return <span className="font-serif italic text-accent">{children}</span>;
}

/** The hero image: a real manuscript page with the notes Galleywright made on it. */
function MarkedPage() {
  return (
    <figure className="relative">
      <div className="rounded-sm border border-rule bg-paper px-6 py-8 shadow-[0_1px_0_#e2d8c8,0_12px_32px_-12px_rgba(42,36,32,0.2)] sm:py-10 sm:pl-10 sm:pr-64">
        <p className="mb-5 text-center font-serif text-xs tracking-wide text-muted">Not Bad for a Tuesday</p>
        <div className="space-y-4 font-serif text-[15px] leading-7 text-foreground sm:text-base sm:leading-8">
          <p>
            James looked at the photograph Brandt had set on the desk between them. Satellite imagery, recent,{" "}
            <span className="rounded-sm bg-accent/10 underline decoration-accent decoration-wavy underline-offset-4">
              taken from approximately three hundred miles up.
            </span>{" "}
            It looked like every other compound in the country. That was the entire point of building it there.
          </p>
          <p>
            &ldquo;Kill or capture,&rdquo; Brandt said. &ldquo;Capture preferred. Kill acceptable. The intelligence
            requirement is the principal in a chair in front of a camera.&rdquo;
          </p>
        </div>
      </div>
      <aside className="mt-4 space-y-3 sm:absolute sm:right-4 sm:top-16 sm:mt-0 sm:w-52 sm:border-l sm:border-dashed sm:border-accent/30 sm:pl-4">
        <div className="rounded-md border border-accent/30 bg-paper p-3 text-xs shadow-sm">
          <p className="font-semibold text-accent">Military Expert</p>
          <p className="mt-1 text-black/70">
            The specific altitude reads as a precise technical claim that invites scrutiny without adding dramatic value.
          </p>
        </div>
        <div className="rounded-md border border-accent/30 bg-paper p-3 text-xs shadow-sm">
          <p className="font-semibold text-leaf">Editor-in-Chief</p>
          <p className="mt-1 text-black/70">
            The Military Expert and the Librarian both flagged this line. Merged into one item: soften or reattribute the
            satellite claim.
          </p>
        </div>
      </aside>
      <p className="mt-3 text-center text-xs text-muted sm:text-left" aria-hidden="true">
        A real page from K.B. Martin&rsquo;s novella <em>Not Bad for a Tuesday</em>, with Galleywright&rsquo;s notes.
      </p>
      <figcaption className="sr-only">
        A page from Not Bad for a Tuesday with two notes in the margin: the Military Expert questions a precise satellite
        altitude, and the Editor-in-Chief merges that note with the Librarian&rsquo;s note on the same line.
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

function TeamScreen() {
  const steps = [
    {
      name: "Developmental Editor",
      reason:
        "A prequel this short lives or dies on whether the single operation and the pivot to becoming a cop land with full weight.",
    },
    {
      name: "Archivist and Story Bible",
      reason: "Part of a series with a 131 entry bible, so names, ages, ranks and timeline must line up with the later books.",
    },
    {
      name: "Military Expert",
      reason: "The whole opening is a SEAL kill or capture mission, so the realism carries the credibility of the book.",
    },
    {
      name: "Line Editor",
      reason: "The goal is production-ready prose, so after the story is locked the sentences need a close pass.",
    },
  ];
  return (
    <ScreenFrame label="Editor-in-Chief: recommended team">
      <p className="text-xs text-muted">Not Bad for a Tuesday, a 5,500 word prequel. Goal: self-publishing.</p>
      <ol className="mt-3 space-y-3 text-sm">
        {steps.map((st, i) => (
          <li key={st.name} className="flex gap-3">
            <span className="font-serif text-lg leading-5 text-accent">{i + 1}</span>
            <div>
              <p className="font-semibold">{st.name}</p>
              <p className="text-black/70">{st.reason}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded border border-rule p-2 text-sm text-black/65">
        <span className="font-medium text-black/80">Skipped: Librarian.</span> Already run three times on this draft,
        so skip unless new facts about places or law were added since.
      </div>
    </ScreenFrame>
  );
}

function FindingScreen() {
  return (
    <ScreenFrame label="Military Expert, Not Bad for a Tuesday">
      <p className="text-sm font-semibold">Satellite imagery described as taken from about three hundred miles up</p>
      <blockquote className="mt-2 border-l-2 border-accent/40 pl-3 font-serif text-sm italic text-black/70">
        Satellite imagery, recent, taken from approximately three hundred miles up. It looked like every other compound
        in the country.
      </blockquote>
      <p className="mt-2 text-sm text-black/70">
        Some imaging satellites do fly in that band, but compound-level detail more often comes from aircraft. The exact
        altitude reads as a precise technical claim that invites scrutiny without adding drama.
      </p>
      <p className="mt-2 text-sm">
        <Pencil>Recommendation:</Pencil> Option A. Drop the altitude and keep the image overhead and recent.
        Option B describes it in more general terms.
      </p>
      <ul className="mt-3 space-y-2 font-serif text-sm">
        <li className="rounded border border-accent/50 bg-accent/5 p-2">
          <span className="font-sans font-medium">Option A.</span>{" "}
          <span className="font-sans text-xs font-semibold text-accent">Recommended</span> Satellite imagery, recent, overhead. It looked like
          every other compound in the country.
        </li>
        <li className="rounded border border-rule p-2">
          <span className="font-sans font-medium">Option B.</span> Overhead imagery, recent, taken from somewhere high
          and far. It looked like every other compound in the country.
        </li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded border border-rule px-2 py-1">Use this</span>
        <span className="rounded border border-rule px-2 py-1">Edit this fix</span>
        <span className="rounded border border-accent bg-accent/5 px-2 py-1 text-accent">Work it out with the editor</span>
        <span className="rounded border border-rule px-2 py-1">Not this</span>
      </div>
    </ScreenFrame>
  );
}

/** The real panel that opens when the author asks to work a note out with its expert. */
function DialogueScreen() {
  return (
    <ScreenFrame label="Work it out with the Military Expert">
      <p className="text-sm font-semibold">Satellite imagery described as taken from about three hundred miles up</p>
      <p className="mt-2 text-xs text-muted">The expert sees your passage, its note, the options it gave you and the pages around it.</p>
      <div className="mt-3 rounded border border-rule p-3">
        <p className="text-sm text-black/45">What should change?</p>
        <div className="mt-6 flex justify-end">
          <span className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white">Ask the editor</span>
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-black/70">
        <li>Ask why it flagged the line.</li>
        <li>Tell it what you want to keep, and why.</li>
        <li>Push back, and get new options for the same passage.</li>
      </ul>
      <p className="mt-3 text-xs text-muted">Keep going as many rounds as you need. Nothing changes until you pick an option.</p>
    </ScreenFrame>
  );
}

function PlanScreen() {
  return (
    <ScreenFrame label="Editor-in-Chief: revision plan for Not Bad for a Tuesday">
      <p className="text-sm text-black/75">
        For a general review, this is a strong, tightly written piece whose craft is not in question. Within the text
        itself, three things matter most.
      </p>
      <div className="mt-4 space-y-4 text-sm">
        <div>
          <p className="text-xs text-muted">Story</p>
          <ol className="mt-1 space-y-2">
            <li>
              <span className="font-semibold">1. Fuse the theme into the raid, don&rsquo;t run it alongside.</span>{" "}
              <span className="text-black/70">
                Three notes from the Developmental Editor and the Literary Agent, merged.
              </span>
            </li>
            <li>
              <span className="font-semibold">2. Make Hatch a person before he dies.</span>{" "}
              <span className="text-black/70">His only humanizing detail arrives after the fatal moment.</span>
            </li>
          </ol>
        </div>
        <div>
          <p className="text-xs text-muted">Scenes (items 3 and 4 not shown)</p>
          <p className="mt-1">
            <span className="font-semibold">5. Reconcile the prep-window and launch-time clock.</span>{" "}
            <span className="text-black/70">
              &ldquo;A little less than an hour&rdquo; at 1842 cannot be squared with wheels up at 2200.
            </span>
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Set aside, with reasons</p>
          <p className="mt-1 text-black/70">
            The lone pursuit of the sniper: <Pencil>no change needed.</Pencil> The manuscript already frames it as a
            deliberately wrong call.
          </p>
        </div>
        <p className="text-black/70">
          Line notes that sit in scenes the story work may rewrite are marked{" "}
          <span className="rounded bg-background px-1.5 py-0.5 text-xs">Wait</span>.
        </p>
      </div>
    </ScreenFrame>
  );
}

function RedlineScreen() {
  return (
    <ScreenFrame label="Tracked changes: the Line Editor's fix applied">
      <p className="font-serif text-[15px] leading-7">
        <span className="text-red-700 line-through">He understood that he</span>{" "}
        <span className="text-accent underline underline-offset-2">He</span> was{" "}
        <span className="text-red-700 line-through">now</span> a civilian
        <span className="text-accent underline underline-offset-2"> now</span>, or close enough to one that the Navy
        would say he was, and <span className="text-red-700 line-through">that</span> the next time he picked up a rifle
        it would be a different rifle in a different uniform with a different patch on the shoulder.
      </p>
      <p className="mt-3 text-sm text-black/70">
        The Line Editor flagged &ldquo;He understood that&rdquo; used twice in one short paragraph and offered this
        rewrite.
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
    <ScreenFrame label="Story bible: Justice Through His Eyes series">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">James Nichols</p>
          <p className="text-sm text-black/70">
            Protagonist. Ex-Navy SEAL turned LAPD detective. Main close-third point of view character.
          </p>
        </div>
        <span className="shrink-0 rounded bg-accent/10 px-2 py-0.5 text-xs text-accent">Confirmed by you</span>
      </div>
      <p className="mt-3 text-xs text-muted">New from Not Bad for a Tuesday, waiting for you to confirm</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Age</dt>
        <dd>28, stated during the Norfolk homecoming</dd>
        <dt className="text-muted">Rank</dt>
        <dd>Petty Officer First Class, Navy SEAL team lead</dd>
      </dl>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
        Timeline flag: at 1842 James has &ldquo;a little less than an hour&rdquo; to get his team ready, but Brandt says
        they are wheels up at 2200. Which time is right?
      </p>
    </ScreenFrame>
  );
}

const EPISODES = [
  "Mail Call",
  "The Brow",
  "Visiting Hours",
  "Background",
  "The Rooms His Father Walked Into",
  "Not Bad for a Tuesday",
];

/** Real output: the limited series treatment for Not Bad for a Tuesday, shortened. */
function TreatmentScreen() {
  return (
    <ScreenFrame label="Screen Adaptation · Treatment · Limited series, 6 episodes">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Logline</p>
      <p className="mt-1 font-serif text-[15px] leading-6">
        On the last night of a six-year career, Navy SEAL Petty Officer James Nichols captures a high-value target in
        Afghanistan and loses the youngest man on his team, then reads a letter from his imprisoned father and makes a
        vow on the flight home: he will trade his rifle for a badge.
      </p>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Episode guide</p>
      <ol className="mt-1 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {EPISODES.map((t, i) => (
          <li key={t}>
            <span className="text-muted">{i + 1}.</span> {t}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Episode 1: Mail Call</p>
      <p className="mt-1 text-sm text-black/75">
        Cliffhanger: a cab in Norfolk, &ldquo;anywhere that has coffee and eggs,&rdquo; the application packet in his sea
        bag, and the thought that closes the chapter, &ldquo;Not bad for a Tuesday,&rdquo; as James sleeps for the first
        time since the LZ.
      </p>
    </ScreenFrame>
  );
}

/** Real output: one slide of the pitch deck, with its speaker notes. */
function DeckScreen() {
  return (
    <ScreenFrame label="Screen Adaptation · Pitch deck · Slide 3 of 12">
      <div className="rounded-md bg-foreground px-5 py-5 text-paper">
        <p className="font-serif text-2xl">The Hook</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-paper/90">
          <li>
            The best operator his commander has ever served with comes home to find the enemy is domestic, institutional,
            and legally untouchable.
          </li>
          <li>He picks the one weapon that can reach it: a police shield.</li>
          <li>Grief and loyalty over spectacle, where prestige TV finds its most durable hits.</li>
        </ul>
      </div>
      <p className="mt-3 text-xs text-muted">Speaker notes</p>
      <p className="mt-0.5 text-sm text-black/75">
        Most special-ops thrillers keep the hero overseas. This one brings him home and makes the enemy the system he is
        sworn to join. The gun is useless here.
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
  {
    title: "Choose what to change",
    body: "Pick an option, write your own, talk it through with the expert, defer it or say no. Nothing changes without you.",
  },
  {
    title: "Save a new draft",
    body: "Your edits are applied in your own Word file, with a redline that shows every change. Earlier drafts are always kept.",
  },
];

function Row({
  title,
  body,
  screen,
  flip,
}: {
  title: string;
  body: string;
  screen: React.ReactNode;
  flip?: boolean;
}) {
  return (
    <div className={`mt-16 grid items-start gap-10 ${flip ? "lg:grid-cols-[1.2fr_1fr]" : "lg:grid-cols-[1fr_1.2fr]"}`}>
      <div className={`lg:pt-6 ${flip ? "lg:order-2" : ""}`}>
        <h3 className="text-2xl">{title}</h3>
        <p className="mt-3 text-black/70">{body}</p>
      </div>
      <div className={flip ? "lg:order-1" : ""}>{screen}</div>
    </div>
  );
}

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
            It is built for novelists writing and revising: thriller, romance, historical, literary. Run any expert on the
            whole book or on a single new chapter. It never rewrites your book behind your back.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href="mailto:kmartin@pandkpublications.com?subject=Galleywright%20invitation"
              className="rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              Request an invitation
            </a>
            <a href="#what-you-see" className="text-sm text-accent underline underline-offset-4">
              See what you get
            </a>
            <Link href="/login" className="text-sm text-muted underline underline-offset-4">
              Sign in
            </Link>
          </div>
        </div>
        <div>
          <MarkedPage />
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
        <h2 className="text-2xl">See it in a minute</h2>
        <video
          className="mt-4 w-full rounded-lg border border-rule shadow-[0_10px_30px_-18px_rgba(27,31,36,0.35)]"
          poster="/welcome/galleywright-tour-poster.jpg"
          controls
          playsInline
          preload="metadata"
        >
          <source
            src="https://d2ol7oe51mr4n9.cloudfront.net/user_3Df4UKaEaRKR5JcLSVZyHye1hnj/ba7c583a-55f4-4df7-80a5-6709db7c093c.mp4"
            type="video/mp4"
          />
          <source src="/welcome/galleywright-tour.mp4" type="video/mp4" />
          A one minute tour of Galleywright: the masthead of experts, the Editor-in-Chief&rsquo;s team, an expert&rsquo;s
          note, editing chapter by chapter, the Literary Agent&rsquo;s read, the revision plan, tracked changes, the
          story bible, and from page to screen: season map, treatment and pitch deck.
        </video>
      </section>

      <section id="what-you-see" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="max-w-2xl text-3xl">What you will see</h2>
        <p className="mt-3 max-w-2xl text-black/70">
          These are the screens you work in, shown with Galleywright&rsquo;s real output on K.B. Martin&rsquo;s novella{" "}
          <em>Not Bad for a Tuesday</em>.
        </p>

        <Row
          title="It starts with a recommendation"
          body="Tell the Editor-in-Chief your goal for this pass. It reads a sample of your book and recommends which experts to run, in what order, and why, along with which to skip. You only run the readers your book needs."
          screen={<TeamScreen />}
        />
        <Row
          flip
          title="Every note comes with a recommendation and choices"
          body="An expert quotes your passage, explains the problem in plain words, recommends what to do, and offers rewrites you can use as they are or edit. Some notes simply say no change is needed and why."
          screen={<FindingScreen />}
        />
        <Row
          title="Talk it through with the expert"
          body="Disagree with a note, or like the idea but not the wording? Open a conversation with the expert who wrote it. Ask why, tell it what you want to keep, push back. It answers and revises its recommendation with new options for the same passage, as many rounds as you need. Nothing changes until you pick one."
          screen={<DialogueScreen />}
        />
        <Row
          flip
          title="One plan instead of five hundred notes"
          body="The Editor-in-Chief reads every expert’s report and gives you a single ranked plan, aimed at your goal for this pass. Where experts disagree, it says so, recommends a call, and tells you why. It also holds back sentence polish in scenes that a bigger fix may cut."
          screen={<PlanScreen />}
        />
        <Row
          title="Your Word file, with every change marked"
          body="When you are ready, Galleywright applies your chosen edits to your own Word file and saves it as a new draft. Each draft comes with a redline, a copy where every change shows as a Word tracked change, so you can review it line by line."
          screen={<RedlineScreen />}
        />
        <Row
          flip
          title="A story bible that keeps you consistent"
          body="A story bible is the record of your characters, places, timeline and the rules of your world. The Archivist builds it from your pages, you confirm what is true, and every expert checks against it. It also carries across a series."
          screen={<BibleScreen />}
        />
      </section>

      <section className="border-y border-rule bg-paper">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-2xl text-3xl">From page to screen</h2>
          <p className="mt-3 max-w-2xl text-black/70">
            When the book is ready, the Screen Adaptation expert turns it into what a producer asks for: a treatment with
            an episode guide and a pitch deck with speaker notes, grounded in your pages and your story bible. These are
            the real ones for <em>Not Bad for a Tuesday</em>, shortened.
          </p>
          <div className="mt-10 grid items-start gap-8 lg:grid-cols-2">
            <TreatmentScreen />
            <DeckScreen />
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

      <section className="bg-leaf text-paper">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl">Galleywright is open by invitation</h2>
            <p className="mt-3 text-paper/85">
              We are working with a small group of novelists while the house takes shape. To ask for an invitation, email{" "}
              <a href="mailto:kmartin@pandkpublications.com?subject=Galleywright%20invitation" className="text-paper underline underline-offset-4">
                kmartin@pandkpublications.com
              </a>{" "}
              and tell us a little about your book. If you already have an account, sign in.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <a
                href="mailto:kmartin@pandkpublications.com?subject=Galleywright%20invitation"
                className="inline-block rounded-md bg-paper px-5 py-2.5 text-sm font-semibold text-leaf hover:bg-background"
              >
                Email for an invitation
              </a>
              <Link href="/login" className="text-sm text-paper underline underline-offset-4">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-rule">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-xs text-muted sm:px-6">
          <span>Galleywright is a P&amp;K Publications project.</span>
          <Link href="/privacy" className="underline underline-offset-4 hover:text-accent">
            Privacy: your manuscript stays yours
          </Link>
        </div>
      </footer>
    </main>
  );
}
