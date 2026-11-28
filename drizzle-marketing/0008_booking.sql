-- Which list each meeting type feeds. No row: the default list and notice apply.
CREATE TABLE marketing_booking_targets (
	event_id TEXT PRIMARY KEY,
	list_id TEXT NOT NULL DEFAULT '',
	tags TEXT NOT NULL DEFAULT '[]',
	consent_text TEXT NOT NULL DEFAULT '',
	updated_at INTEGER NOT NULL
);
