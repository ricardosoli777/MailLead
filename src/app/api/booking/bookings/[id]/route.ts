import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingPayments, bookings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { approveBooking, cancelBooking, declineBookings, markNoShow } from "@/lib/booking/bookings";
import { sendBookingConfirmation } from "@/lib/booking/confirmation";
import { markBookingEvent } from "@/lib/booking/events";
import { syncBookingToCalendars } from "@/lib/booking/sync";
import { getBlocks, notifyWaitlist, saveBlocks } from "@/lib/booking/guards";
import { manageUrl, sendBookingChange } from "@/lib/booking/notices";
import type { BookingEventRecord } from "@/lib/booking/types";
import { users } from "@/db/schema";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import type { BookingRouteContext } from "./types";

/** The owner cancels a booking (the guest is told) or records that the guest did not come. */
export async function POST(request: Request, { params }: BookingRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const { id } = await params;
	const db = getDb(env);
	const [booking] = await db.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, user.id))).limit(1);
	if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
	const body = await request.json().catch(() => null) as { action?: unknown; reason?: unknown } | null;
	if (body?.action === "delete") {
		if (booking.status !== "canceled") return NextResponse.json({ error: "Cancel the booking before deleting it" }, { status: 409 });
		const [payment] = await db.select({ status: bookingPayments.status }).from(bookingPayments).where(eq(bookingPayments.bookingId, id)).limit(1);
		if (payment && ["pending", "paid", "late_paid"].includes(payment.status)) return NextResponse.json({ error: "This booking has a payment that must remain in the audit trail" }, { status: 409 });
		await db.delete(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, user.id), eq(bookings.status, "canceled")));
		return NextResponse.json({ done: true });
	}
	if (body?.action === "cancel") {
		const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
		if (!(await cancelBooking(db, booking, reason))) return NextResponse.json({ error: "This booking is already closed" }, { status: 409 });
		await markBookingEvent(env, booking, "canceled");
		await syncBookingToCalendars(env, booking, "remove");
		await sendBookingChange(env, booking, { kind: "canceled", by: "host", publicOrigin: new URL(request.url).origin, reason });
		await notifyWaitlist(env, booking, new URL(request.url).origin);
		return NextResponse.json({ done: true });
	}
	const origin = new URL(request.url).origin;
	if (body?.action === "approve") {
		const approved = await approveBooking(db, user.id, id);
		if (!approved) return NextResponse.json({ error: "This booking is no longer waiting" }, { status: 409 });
		const { booking: row, token } = approved;
		row.location = (await syncBookingToCalendars(env, row, "create")) ?? row.location;
		const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, user.id)).limit(1);
		// Built from the booking itself, so a type switched off since can still be confirmed.
		const event = { id: row.eventId, userId: row.userId, name: row.eventName, location: row.location, timeZone: row.timeZone, description: "" } as BookingEventRecord;
		await sendBookingConfirmation(env, { event, hostName: host?.name ?? "", guestName: row.guestName, guestEmail: row.guestEmail, notes: "", startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), locale: row.locale, publicOrigin: origin, uid: row.id, manageLink: manageUrl(env, origin, token) });
		return NextResponse.json({ done: true });
	}
	if (body?.action === "decline") {
		const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
		const [declined] = await declineBookings(db, and(eq(bookings.id, id), eq(bookings.userId, user.id)), reason);
		if (!declined) return NextResponse.json({ error: "This booking is no longer waiting" }, { status: 409 });
		await markBookingEvent(env, declined, "declined");
		await sendBookingChange(env, declined, { kind: "declined", by: "host", publicOrigin: origin, reason });
		await notifyWaitlist(env, declined, origin);
		return NextResponse.json({ done: true });
	}
	if (body?.action === "block") {
		await saveBlocks(db, user.id, [...(await getBlocks(db, user.id)), booking.guestEmail]);
		return NextResponse.json({ done: true });
	}
	if (body?.action === "no_show" || body?.action === "attended") {
		if (!(await markNoShow(db, user.id, id, body.action === "no_show"))) return NextResponse.json({ error: "Not possible for this booking" }, { status: 409 });
		await markBookingEvent(env, booking, body.action === "no_show" ? "no_show" : "completed");
		return NextResponse.json({ done: true });
	}
	return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
