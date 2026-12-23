-- Whole-story check. Before a chosen edit goes into a Word file or a new
-- draft it is read against the complete manuscript, the author's settled
-- decisions and the other chosen edits. The verdict is kept on the edit:
-- fits, reworked (with new wording to approve) or held (with the passage that
-- shows why). The author can overrule it (Constitution Amendment 004).

BEGIN;

alter table public.expert_edit_choices
  add column if not exists story_check jsonb null;

COMMIT;
