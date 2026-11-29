import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingPayments, bookings, users } from "@/db/schema";
import { normalizeEmail } from "@/lib/marketing/contacts-utils";

/** Payment may precede double opt-in. Reconcile after consent without creating it or renewing an existing tag. */
export async function reconcilePaidContact(env: CloudflareEnv, email: string, eventId: string, now = Date.now()) {
	const marketing = env.MARKETING_DB;
	if (!marketing) return;
	const normalized = normalizeEmail(email);
	const [paid] = await getDb(env).select({ id: bookings.id }).from(bookings).innerJoin(bookingPayments, eq(bookingPayments.bookingId, bookings.id)).innerJoin(users, eq(users.id, bookings.userId))
		.where(and(eq(bookings.guestEmail, normalized), eq(bookings.eventId, eventId), eq(bookingPayments.status, "paid"), eq(users.isPrimaryAdmin, true))).limit(1);
	if (!paid) return;
	const contact = await marketing.prepare("SELECT id FROM marketing_contacts WHERE email = ?").bind(normalized).first<{ id: string }>();
	if (!contact) return;
	await marketing.batch([
		marketing.prepare("DELETE FROM marketing_contact_tags WHERE contact_id = ? AND tag = ?").bind(contact.id, "pagamento-pendente"),
		marketing.prepare("INSERT INTO marketing_contact_tags (contact_id, tag, created_at) VALUES (?, ?, ?) ON CONFLICT (contact_id, tag) DO NOTHING").bind(contact.id, "agendou-pago", now),
	]);
}
