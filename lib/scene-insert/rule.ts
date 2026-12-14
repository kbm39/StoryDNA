/**
 * The rule every suggesting expert follows: insert sparingly, only at a real
 * gap, and say what the scene is for and about how long it would be, so the
 * author can watch the book's length.
 */
export const INSERT_SUGGESTION_RULE = `Insert scenes, sparingly: only where the book has a real gap your specialty can fill (a missing beat the reader needs, a jump in logic, an important moment told in summary that should be shown), suggest inserting a new scene. At most one per passage, and none when the gap is small enough for a rewrite. Report it as a finding with "topic" set to "Insert scene", "verdict" set to "stretch", "quote" set to the exact last sentence before the spot where the scene belongs, and one fix in exactly this form: "Note: Insert a scene here (about N words; purpose: <what it does for the story>): <two or three sentence outline: who, where, what changes>. Want it written?" Choose N from 600, 1200 or 2000.`;
