import { NextResponse } from "next/server";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { availableBookingSlots } from "@/lib/booking/availability";
import { recordBooking } from "@/lib/booking/bookings";
import { syncNewBooking } from "@/lib/booking/sync";
import { markBookingEvent } from "@/lib/booking/events";
import { sendBookingConfirmation } from "@/lib/booking/confirmation";
import { createBookedCalendarEvents } from "@/lib/booking/create";
import { manageUrl } from "@/lib/booking/notices";
import { resolveLocale } from "@/lib/i18n/utils";
import { loadPublicBookingEvent } from "../../public/booking/[eventId]/utils";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { listBookings, messagesOf } from "@/lib/booking/bookings";
import type { BookingListItem } from "@/lib/booking/bookings-types";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { getOptions } from "@/lib/booking/options";
import { bookingPayments } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { chunkIds } from "@/lib/calendar/chunks";
import { assignedHost } from "@/lib/booking/teams";
import { isMissingTableError } from "@/lib/database-errors";

/** The signed-in user's bookings, newest meeting first. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const rows = await listBookings(getDb(env), user.id);
	const messages = await messagesOf(getDb(env), rows.map((row) => row.id));
	const payments = new Map<string, NonNullable<BookingListItem["payment"]>>();
	try {
		for (const ids of chunkIds(rows.map((row) => row.id))) {
			for (const payment of await getDb(env).select({ bookingId: bookingPayments.bookingId, status: bookingPayments.status, amount: bookingPayments.amount, currency: bookingPayments.currency, error: bookingPayments.error }).from(bookingPayments).where(inArray(bookingPayments.bookingId, ids))) payments.set(payment.bookingId, payment);
		}
	} catch (failure) { if (!isMissingTableError(failure)) throw failure; }
	const items: BookingListItem[] = rows.map((row) => {
		let guestEmails: string[] = [];
		try { guestEmails = JSON.parse(row.guestEmails) as string[]; } catch { /* kept empty */ }
		return { id: row.id, eventId: row.eventId, location: row.location, eventName: row.eventName, guestName: row.guestName, guestEmail: row.guestEmail, guestEmails, phone: row.phone, details: row.details, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), status: row.status, cancelReason: row.cancelReason, createdAt: row.createdAt.toISOString(), messages: messages.get(row.id) ?? [], ...(payments.has(row.id) ? { payment: payments.get(row.id) } : {}) };
	});
	return NextResponse.json({ bookings: items });
}

/**
 * The owner books a free time for a client, who gets the usual confirmation and link. Nobody is added to a
 * marketing list here: only people who booked themselves are.
 */
export async function POST(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = await request.json().catch(() => null) as { eventId?: unknown; startsAt?: unknown; name?: unknown; email?: unknown; notes?: unknown; locale?: unknown } | null;
	const name = typeof body?.name === "string" ? body.name.trim() : "";
	const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
	const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, 2000) : "";
	if (typeof body?.eventId !== "string" || !name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return NextResponse.json({ error: "Enter the client's name and e-mail." }, { status: 400 });
	const found = await loadPublicBookingEvent(body.eventId);
	if (!found || found.event.userId !== user.id) return NextResponse.json({ error: "Booking event not found" }, { status: 404 });
	if ((await getOptions(getDb(env), found.event.id)).payment) return NextResponse.json({ error: "Envie o link público deste tipo ao cliente para que ele conclua o pagamento." }, { status: 409 });
	const slot = (await availableBookingSlots(env, found.event, undefined, [], true)).find((item) => item.startsAt === body.startsAt);
	if (!slot) return NextResponse.json({ error: "That time is no longer available." }, { status: 409 });
	const calendarIds: string[] = [];
	if (!(await createBookedCalendarEvents(env, found.event, name, email, slot.startsAt, slot.endsAt, [], notes, calendarIds))) return NextResponse.json({ error: "That time is no longer available." }, { status: 409 });
	const locale = resolveLocale(typeof body.locale === "string" ? body.locale : undefined);
	const record = await recordBooking(env, { event: found.event, guestName: name, guestEmail: email, guestEmails: [], phone: "", details: notes, startsAt: slot.startsAt, endsAt: slot.endsAt, calendarIds, locale });
	const meet = record ? await syncNewBooking(env, record.id) : null;
	if (record) found.hostName = (await assignedHost(getDb(env), record.id))?.name ?? found.hostName;
	// Booking for a client adds nobody to marketing; someone already there is marked as booked.
	await markBookingEvent(env, { userId: found.event.userId, guestEmail: email, id: record?.id }, "created");
	const origin = new URL(request.url).origin;
	await sendBookingConfirmation(env, { event: meet ? { ...found.event, location: meet } : found.event, hostName: found.hostName, guestName: name, guestEmail: email, notes: "", startsAt: slot.startsAt, endsAt: slot.endsAt, locale, publicOrigin: origin, uid: record?.id, manageLink: record ? manageUrl(env, origin, record.token) : undefined });
	return NextResponse.json({ booked: true });
}
