/**
 * What happens to a booking becomes a tag on the Marketing contact, so a funnel can start from it (R9.3). Only a
 * contact already there is tagged: an event never adds a person or a consent, and the funnel itself still skips
 * whoever unsubscribed or is blocked (R9.6). Marketing belongs to the primary administrator, so only their
 * bookings count.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { normalizeEmail } from "@/lib/marketing/contacts-utils";
import { notifyBookingWebhooks } from "./webhooks";
import { BOOKING_EVENT_TAGS, type BookingEventKind } from "./events-utils";

export async function markBookingEvent(env: CloudflareEnv, booking: { userId: string; guestEmail: string; id?: string }, kind: BookingEventKind, now = Date.now()): Promise<void> {
	// Every booking event passes here, so webhooks hear all of them, with or without Marketing.
	if (booking.id) await notifyBookingWebhooks(env, booking.id, kind);
	const marketing = env.MARKETING_DB;
	if (!marketing) return;
	try {
		const [owner] = await getDb(env).select({ primary: users.isPrimaryAdmin }).from(users).where(eq(users.id, booking.userId)).limit(1);
		if (!owner?.primary) return;
		const contact = await marketing.prepare("SELECT id FROM marketing_contacts WHERE email = ?").bind(normalizeEmail(booking.guestEmail)).first<{ id: string }>();
		if (!contact) return;
		const { tag, clears } = BOOKING_EVENT_TAGS[kind];
		const statements = clears.map((old) => marketing.prepare("DELETE FROM marketing_contact_tags WHERE contact_id = ? AND tag = ?").bind(contact.id, old));
		// The date is renewed: a funnel takes whoever got the tag after it was switched on.
		if (tag) statements.push(marketing.prepare("INSERT INTO marketing_contact_tags (contact_id, tag, created_at) VALUES (?, ?, ?) ON CONFLICT (contact_id, tag) DO UPDATE SET created_at = excluded.created_at").bind(contact.id, tag, now));
		await marketing.batch(statements);
	} catch (error) {
		// The booking stands: a marketing failure must not undo or hide it.
		console.error("Booking event was not recorded in marketing", { kind, error });
	}
}
