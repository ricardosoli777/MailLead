import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { availableBookingSlots } from "@/lib/booking/availability";
import { calendarIdsOf, cancelBooking, findByToken, guestCanChange, MAX_GUEST_CHANGES, rescheduleBooking, stillInCalendar } from "@/lib/booking/bookings";
import { markBookingEvent } from "@/lib/booking/events";
import { syncBookingToCalendars } from "@/lib/booking/sync";
import { manageUrl, sendBookingChange } from "@/lib/booking/notices";
import { notifyWaitlist } from "@/lib/booking/guards";
import { getBookingRules } from "@/lib/booking/rules";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { getEnv } from "@/lib/cloudflare";
import { loadPublicBookingEvent } from "../../booking/[eventId]/utils";
import type { ManageRouteContext } from "./types";
import { assignedHost } from "@/lib/booking/teams";

/** Holding the secret link is the whole authorisation; an unknown one tells nothing apart from a removed booking. */
async function load(token: string) {
	const env = getEnv();
	const db = getDb(env);
	const booking = await findByToken(db, token);
	if (!booking) return null;
	// A type removed or switched off can still be canceled, only not moved.
	const found = await loadPublicBookingEvent(booking.eventId);
	if (found) found.event = { ...found.event, durationMinutes: Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000), location: booking.location };
	const rules = await getBookingRules(db, booking.eventId);
	// The host removing the meeting from the calendar cancels it for the guest too.
	const gone = booking.status === "confirmed" && booking.startsAt.getTime() > Date.now() && !(await stillInCalendar(db, booking));
	const canChange = !gone && guestCanChange(booking, rules.changeNoticeMinutes);
	return { env, db, booking: gone ? { ...booking, status: "canceled" as const } : booking, found, canChange, canMove: canChange && !!found && booking.changes < MAX_GUEST_CHANGES };
}

export async function GET(_request: Request, { params }: ManageRouteContext) {
	const state = await load((await params).token);
	if (!state) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
	const { env, db, booking, found, canChange, canMove } = state;
	const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, booking.userId)).limit(1);
	return NextResponse.json({
		booking: { eventName: booking.eventName, hostName: (await assignedHost(db, booking.id))?.name ?? found?.hostName ?? host?.name ?? "", guestName: booking.guestName, location: booking.location, startsAt: booking.startsAt.toISOString(), endsAt: booking.endsAt.toISOString(), status: booking.status, color: normalizeCalendarColor(found?.event.color) },
		canChange,
		canMove,
		slots: canMove ? await availableBookingSlots(env, found!.event, undefined, calendarIdsOf(booking)) : [],
	}, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, { params }: ManageRouteContext) {
	if (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
	const { token } = await params;
	const state = await load(token);
	if (!state) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
	const { env, db, booking, found, canChange, canMove } = state;
	const body = await request.json().catch(() => null) as { action?: unknown; startsAt?: unknown; reason?: unknown } | null;
	const origin = new URL(request.url).origin;
	if (!canChange) return NextResponse.json({ error: "This booking can no longer be changed" }, { status: 409 });
	if (body?.action === "cancel") {
		const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
		if (!(await cancelBooking(db, booking, reason))) return NextResponse.json({ error: "This booking can no longer be changed" }, { status: 409 });
		await markBookingEvent(env, booking, "canceled");
		await syncBookingToCalendars(env, booking, "remove");
		await sendBookingChange(env, booking, { kind: "canceled", by: "guest", publicOrigin: origin, reason });
		await notifyWaitlist(env, booking, origin);
		return NextResponse.json({ done: true });
	}
	if (body?.action === "reschedule") {
		if (!canMove) return NextResponse.json({ error: "This booking can no longer be changed" }, { status: 409 });
		const slots = await availableBookingSlots(env, found!.event, undefined, calendarIdsOf(booking));
		const slot = slots.find((item) => item.startsAt === body.startsAt);
		const moved = slot ? await rescheduleBooking(env, found!.event, booking, slot.startsAt, slot.endsAt) : null;
		if (!moved) return NextResponse.json({ error: "That time is no longer available" }, { status: 409 });
		await markBookingEvent(env, moved, "rescheduled");
		await syncBookingToCalendars(env, moved, "move");
		await sendBookingChange(env, moved, { kind: "rescheduled", by: "guest", publicOrigin: origin, manageLink: manageUrl(env, origin, token) });
		return NextResponse.json({ done: true });
	}
	return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
