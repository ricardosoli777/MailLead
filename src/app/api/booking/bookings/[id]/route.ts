import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { cancelBooking, markNoShow } from "@/lib/booking/bookings";
import { sendBookingChange } from "@/lib/booking/notices";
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
	if (body?.action === "cancel") {
		const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
		if (!(await cancelBooking(db, booking, reason))) return NextResponse.json({ error: "This booking is already closed" }, { status: 409 });
		await sendBookingChange(env, booking, { kind: "canceled", by: "host", publicOrigin: new URL(request.url).origin, reason });
		return NextResponse.json({ done: true });
	}
	if (body?.action === "no_show" || body?.action === "attended") {
		if (!(await markNoShow(db, user.id, id, body.action === "no_show"))) return NextResponse.json({ error: "Not possible for this booking" }, { status: 409 });
		return NextResponse.json({ done: true });
	}
	return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
