/**
 * Everyone who sends the booking form goes to the list connected to the meeting type (R9.2, R9.5, R9.6):
 * after confirming by e-mail when the type asks for it. The settings live
 * in MARKETING_DB, so the mail database needs no migration.
 */
import { isMissingTableError } from "@/lib/database-errors";
import { allowWhatsApp, requestConfirmation } from "@/lib/marketing/capture";
import { canReceive, createMailingList, importContacts } from "@/lib/marketing/contacts";
import { cleanFields, emailHash, isRoleAddress, isValidEmail, normalizeEmail, normalizeTags } from "@/lib/marketing/contacts-utils";
import { BOOKING_MADE_TAG } from "./events-utils";
import type { BookingContact, BookingMarketing, BookingMarketingInput } from "./marketing-types";

export const DEFAULT_BOOKING_LIST = "Agendamentos";
export const FREE_BOOKING_TAG = "agendou-gratis";
export const MAX_NOTICE = 500;

const empty = (): BookingMarketing => ({ listId: "", tags: [], consentText: "", doubleOptIn: false });

/** The editor's marketing fields, or null when the request does not carry them. */
export function parseBookingMarketingInput(body: unknown): BookingMarketingInput | null {
	const value = (body ?? {}) as { marketingListId?: unknown; marketingNewList?: unknown; marketingTags?: unknown; marketingConsent?: unknown; marketingDoubleOptIn?: unknown };
	if (value.marketingListId === undefined && value.marketingTags === undefined && value.marketingConsent === undefined && value.marketingDoubleOptIn === undefined) return null;
	const text = (input: unknown, max: number) => (typeof input === "string" ? input.trim().slice(0, max) : "");
	return { listId: text(value.marketingListId, 80), newList: text(value.marketingNewList, 100), tags: normalizeTags(value.marketingTags), consentText: text(value.marketingConsent, MAX_NOTICE), doubleOptIn: value.marketingDoubleOptIn === true };
}

export async function readBookingMarketing(db: D1Database, eventId: string): Promise<BookingMarketing> {
	try {
		const row = await db.prepare("SELECT * FROM marketing_booking_targets WHERE event_id = ?").bind(eventId).first<{ list_id: string; tags: string; consent_text: string; double_opt_in?: number }>();
		return row ? { listId: row.list_id, tags: JSON.parse(row.tags) as string[], consentText: row.consent_text, doubleOptIn: row.double_opt_in !== 0 } : empty();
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

/** All at the defaults removes the row, so the defaults apply again. */
export async function saveBookingMarketing(db: D1Database, eventId: string, input: BookingMarketingInput, now = Date.now()): Promise<void> {
	const listId = input.newList ? (await listNamed(db, input.newList)) ?? "" : input.listId;
	if (!listId && !input.tags.length && !input.consentText && !input.doubleOptIn) {
		await db.prepare("DELETE FROM marketing_booking_targets WHERE event_id = ?").bind(eventId).run();
		return;
	}
	await db.prepare(`INSERT INTO marketing_booking_targets (event_id, list_id, tags, consent_text, double_opt_in, updated_at) VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT (event_id) DO UPDATE SET list_id = excluded.list_id, tags = excluded.tags, consent_text = excluded.consent_text, double_opt_in = excluded.double_opt_in, updated_at = excluded.updated_at`)
		.bind(eventId, listId, JSON.stringify(input.tags), input.consentText, input.doubleOptIn ? 1 : 0, now).run();
}

/**
 * Records the person with the notice they saw, or asks them to confirm first. Booking alone never brings
 * back someone blocked or unsubscribed (R9.6). Returns whether a confirmation was asked for.
 */
export async function recordBookingContact(db: D1Database, input: BookingContact, now = Date.now()): Promise<{ confirm: boolean }> {
	const settings = await readBookingMarketing(db, input.eventId);
	const chosen = settings.listId && (await db.prepare("SELECT 1 AS ok FROM marketing_lists WHERE id = ?").bind(settings.listId).first()) ? settings.listId : null;
	const listId = chosen ?? (await listNamed(db, DEFAULT_BOOKING_LIST));
	const email = normalizeEmail(input.email);
	const name = input.name.trim().slice(0, 120);
	const source = `agendamento ${input.eventName}`;
	// Kept until they confirm; for a contact already there, markBookingEvent renews it.
	const tags = [...new Set([...(input.awaitingPayment ? ["pagamento-pendente"] : [FREE_BOOKING_TAG, BOOKING_MADE_TAG]), ...settings.tags, ...(input.deferredCampaignId ? [`calendar-defer:${input.deferredCampaignId.toLowerCase()}`] : [])])];
	const fields = cleanFields(input.fields);
	if (settings.doubleOptIn && listId) {
		// Someone already receiving from this list has nothing to confirm.
		const known = await db.prepare("SELECT id FROM marketing_contacts WHERE email = ?").bind(email).first<{ id: string }>();
		if (!known || !(await canReceive(db, known.id, listId))) {
			if (!isValidEmail(email) || isRoleAddress(email)) return { confirm: false };
			const result = await requestConfirmation(db, { formId: `booking:${input.eventId}`, email, name, fields, phone: input.whatsapp?.phone ?? "", context: { name: source, listId, tags, consentText: input.noticeText, whatsappText: input.whatsapp?.text } }, (to, _name, token) => input.sendConfirmation(to, token, listId), now);
			return { confirm: result.ok };
		}
	}
	await importContacts(db, [{ line: 1, email, name, fields }], { listId, consent: { source, text: input.noticeText, consentedAt: now }, tags, origin: "agendamento", now });
	// Nobody proved this address is theirs: where confirmation is asked for, a number already kept is not replaced.
	if (input.whatsapp && !(await db.prepare("SELECT 1 AS ok FROM marketing_suppressions WHERE email_hash = ?").bind(await emailHash(email)).first())) {
		await allowWhatsApp(db, source, input.whatsapp.text, email, input.whatsapp.phone, settings.doubleOptIn ? "new" : "typed", now);
	}
	return { confirm: false };
}

/** Adds each type's marketing fields for the editor. */
export async function withBookingMarketing<T extends { id: string }>(db: D1Database, events: T[]) {
	return Promise.all(events.map(async (event) => {
		const settings = await readBookingMarketing(db, event.id);
		return { ...event, marketingListId: settings.listId, marketingTags: settings.tags.join(", "), marketingConsent: settings.consentText, marketingDoubleOptIn: settings.doubleOptIn };
	}));
}
