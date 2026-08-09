/*
  # Archive processed feedback

  Keeps the admin inbox clean without deleting support history.
*/

ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS feedback_inbox_created_idx
  ON public.feedback (created_at DESC)
  WHERE archived_at IS NULL;
