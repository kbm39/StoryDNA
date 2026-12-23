"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { wholeStorySystem } from "@/lib/story-check/whole-book.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";
import {
  buildReworkUserPrompt,
  contextAround,
  parseRework,
  reworkSystem,
  type ReworkTurn,
} from "@/lib/rework/rework.ts";

type Fail = { ok: false; error: string };

/**
 * One round of working a fix out with the expert who flagged it. Returns the
 * expert's short reply and new options for the same passage. Nothing is saved
 * until the author picks an option.
 */
export async function reworkFinding(input: {
  manuscriptId: string;
  expertKey: string;
  findingTitle: string;
  observation: string;
  passage: string;
  originalOptions: string[];
  history: ReworkTurn[];
  instruction: string;
}): Promise<{ ok: true; reply: string; options: string[] } | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const instruction = input.instruction.trim();
  if (!instruction) return { ok: false, error: "Tell the editor what you want first." };
  if (!input.passage.trim()) return { ok: false, error: "This finding has no quoted passage to rework." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };

  const ctx = await getManuscriptReviewContext(input.manuscriptId);
  const context = ctx?.extractedText ? contextAround(ctx.extractedText, input.passage) : null;
  const model = process.env.REWORK_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic().messages.create({
      model,
      max_tokens: 6000,
      system: wholeStorySystem(ctx?.extractedText ?? "", reworkSystem(input.expertKey)),
      messages: [
        {
          role: "user",
          content: buildReworkUserPrompt({
            findingTitle: input.findingTitle,
            observation: input.observation,
            passage: input.passage,
            context,
            originalOptions: input.originalOptions.slice(0, 4),
            history: input.history.slice(-10),
            instruction: instruction.slice(0, 2000),
          }),
        },
      ],
    });
    const raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseRework(raw, input.passage);
    if (!parsed) return { ok: false, error: "The editor's answer could not be read. Try saying it another way." };
    return { ok: true, ...parsed };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}
