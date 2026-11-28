-- A meeting type may ask the person to confirm by e-mail before campaigns reach them. On unless turned off.
ALTER TABLE marketing_booking_targets ADD COLUMN double_opt_in INTEGER NOT NULL DEFAULT 1;
-- A confirmation that did not come from a capture form carries here what it will subscribe to.
ALTER TABLE marketing_pending ADD COLUMN context TEXT NOT NULL DEFAULT '';
