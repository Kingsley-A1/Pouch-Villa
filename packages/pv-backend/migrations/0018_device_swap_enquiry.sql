-- Swap enquiries share the contact inbox, staff permissions and follow-up states.
-- The structured condition report belongs to the same enquiry and is staff-only.
ALTER TABLE contact_request ADD COLUMN IF NOT EXISTS device_swap JSONB;

CREATE INDEX IF NOT EXISTS contact_request_swap_queue_idx
  ON contact_request (status, submitted_at DESC, id DESC)
  WHERE deleted_at IS NULL AND device_swap IS NOT NULL;
