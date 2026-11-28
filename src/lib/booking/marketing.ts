/**
 * Everyone who sends the booking form becomes a marketing contact (R9.2, R9.5, R9.6) in the list connected
 * to the meeting type. The settings live in MARKETING_DB, so the mail database needs no migration.
 */
import { isMissingTableError } from "@/lib/database-errors";
import { createMailingList, importContacts } from "@/lib/marketing/contacts";
import { normalizeEmail, normalizeTags } from "@/lib/marketing/contacts-utils";
import type { BookingContact, BookingMarketing, BookingMarketingInput } from "./marketing-types";

export const DEFAULT_BOOKING_LIST = "Agendamentos";
export const FREE_BOOKING_TAG = "agendou-gratis";
export const MAX_NOTICE = 500;

const empty = (): BookingMarketing => ({ listId: "", tags: [], consentText: "" });

/** The editor's marketing fields, or null when the request does not carry them. */
export function parseBookingMarketingInput(body: unknown): BookingMarketingInput | null {
	const value = (body ?? {}) as { marketingListId?: unknown; marketingNewList?: unknown; marketingTags?: unknown; marketingConsent?: unknown };
	if (value.marketingListId === undefined && value.marketingTags === undefined && value.marketingConsent === undefined) return null;
	const text = (input: unknown, max: number) => (typeof input === "string" ? input.trim().slice(0, max) : "");
	return { listId: text(value.marketingListId, 80), newList: text(value.marketingNewList, 100), tags: normalizeTags(value.marketingTags), consentText: text(value.marketingConsent, MAX_NOTICE) };
}

export async function readBookingMarketing(db: D1Database, eventId: string): Promise<BookingMarketing> {
	try {
		const row = await db.prepare("SELECT list_id, tags, consent_text FROM marketing_booking_targets WHERE event_id = ?").bind(eventId).first<{ list_id: string; tags: string; consent_text: string }>();
		return row ? { listId: row.list_id, tags: JSON.parse(row.tags) as string[], consentText: row.consent_text } : empty();
	} catch (error) {
		if (isMissingTableError(error)) return empty();
		throw error;
	}
}

/** A list with this name, creating it when there is none. */
async function listNamed(db: D1Database, name: string): Promise<string | null> {
	const find = () => db.prepare("SELECT id FROM marketing_lists WHERE name = ?").bind(name).first<{ id: string }>();
	return (await find())?.id ?? (await createMailingList(db, name))?.id ?? (await find())?.id ?? null;
}

/** All empty removes the row, so the defaults apply again. */
export async function saveBookingMarketing(db: D1Database, eventId: string, input: BookingMarketingInput, now = Date.now()): Promise<void> {
	const listId = input.newList ? (await listNamed(db, input.newList)) ?? "" : input.listId;
	if (!listId && !input.tags.length && !input.consentText) {
		await db.prepare("DELETE FROM marketing_booking_targets WHERE event_id = ?").bind(eventId).run();
		return;
	}
	await db.prepare(`INSERT INTO marketing_booking_targets (event_id, list_id, tags, consent_text, updated_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (event_id) DO UPDATE SET list_id = excluded.list_id, tags = excluded.tags, consent_text = excluded.consent_text, updated_at = excluded.updated_at`)
		.bind(eventId, listId, JSON.stringify(input.tags), input.consentText, now).run();
}

/** Records the person with the notice they saw. A blocked or unsubscribed address stays that way (R9.6). */
export async function recordBookingContact(db: D1Database, input: BookingContact, now = Date.now()): Promise<void> {
	const settings = await readBookingMarketing(db, input.eventId);
	const chosen = settings.listId && (await db.prepare("SELECT 1 AS ok FROM marketing_lists WHERE id = ?").bind(settings.listId).first()) ? settings.listId : null;
	await importContacts(db, [{ line: 1, email: normalizeEmail(input.email), name: input.name.trim().slice(0, 120), fields: {} }], {
		listId: chosen ?? (await listNamed(db, DEFAULT_BOOKING_LIST)),
		consent: { source: `agendamento ${input.eventName}`, text: input.noticeText, consentedAt: now },
		tags: [...new Set([FREE_BOOKING_TAG, ...settings.tags])],
		origin: "agendamento",
		now,
	});
}

/** Adds each type's marketing fields for the editor. */
export async function withBookingMarketing<T extends { id: string }>(db: D1Database, events: T[]) {
	return Promise.all(events.map(async (event) => {
		const settings = await readBookingMarketing(db, event.id);
		return { ...event, marketingListId: settings.listId, marketingTags: settings.tags.join(", "), marketingConsent: settings.consentText };
	}));
}
