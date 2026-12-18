import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy · Galleywright",
  description: "How Galleywright handles your manuscript: it stays yours, it stays private, and it is never sold or used to train AI.",
};

const CONTACT = "kmartin@pandkpublications.com";

/** Plain-language privacy page for authors. Public, no sign-in needed. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14 sm:px-6">
      <h1 className="text-4xl leading-tight">Privacy: your manuscript stays yours</h1>
      <p className="mt-2 text-sm text-muted">Last updated December 18, 2026</p>

      <div className="mt-8 space-y-8 text-black/80">
        <section>
          <h2 className="text-2xl">The short version</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>You own your book. Uploading it gives Galleywright no rights to it.</li>
            <li>Only you, and the people you invite to your account, can see your manuscripts and reviews.</li>
            <li>We never sell your work or your information, and we never use your manuscript to train an AI model.</li>
            <li>Ask us to delete your work or your account and we will delete it.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-2xl">What we keep</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>Your account: your name, email address and sign-in details.</li>
            <li>
              Your work: the manuscripts you upload, the drafts Galleywright saves for you, the experts&rsquo; reviews, your
              decisions on them, and your story bible.
            </li>
            <li>Basic records the site needs to run, such as when a review ran and what it cost.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-2xl">How your manuscript is used</h2>
          <p className="mt-3">
            Only to do what you ask. When you run an expert, the passages it needs are sent to an AI model to write its
            review, and the review is saved to your account. Nothing runs on your book unless you start it.
          </p>
          <p className="mt-3">
            The AI models are Anthropic&rsquo;s Claude models, used through Anthropic&rsquo;s commercial service. Under its
            commercial terms, Anthropic does not train its models on what we send it.
          </p>
        </section>

        <section>
          <h2 className="text-2xl">Who else handles it</h2>
          <p className="mt-3">
            A few companies run parts of the site for us. They handle your data only to provide their service:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>Anthropic, for the AI reviews.</li>
            <li>Supabase, which stores your account, manuscripts and reviews.</li>
            <li>Vercel, which hosts the website.</li>
            <li>Resend, which sends account emails such as invitations and password resets.</li>
          </ul>
          <p className="mt-3">
            We do not share your work with other authors, publishers, agents or anyone else unless you ask us to, or the
            law requires it.
          </p>
        </section>

        <section>
          <h2 className="text-2xl">Deleting your work</h2>
          <p className="mt-3">
            To delete a manuscript and everything made from it (its drafts, reviews, decisions and story bible entries),
            or to close your account and delete everything in it, email{" "}
            <a href={`mailto:${CONTACT}`} className="text-accent underline underline-offset-4">
              {CONTACT}
            </a>
            .
          </p>
        </section>

        <section>
          <h2 className="text-2xl">Questions</h2>
          <p className="mt-3">
            Email{" "}
            <a href={`mailto:${CONTACT}`} className="text-accent underline underline-offset-4">
              {CONTACT}
            </a>
            . Galleywright is a P&amp;K Publications project.
          </p>
        </section>
      </div>

      <p className="mt-12 text-sm">
        <Link href="/welcome" className="text-accent underline underline-offset-4">
          Back to Galleywright
        </Link>
      </p>
    </main>
  );
}
