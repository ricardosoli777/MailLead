import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { createInvite, INVITE_DAYS } from "@/lib/booking/invites";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import type { BookingEventRouteContext } from "../types";

/** A new single-use link for one of the signed-in user's booking types. Shown once. */
export async function POST(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const { eventId } = await params;
	const db = getDb(env);
	const [event] = await db.select({ id: bookingEvents.id }).from(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).limit(1);
	if (!event) return NextResponse.json({ error: "Booking event not found" }, { status: 404 });
	const days = Number(((await request.json().catch(() => null)) as { days?: unknown } | null)?.days ?? 0);
	if (!INVITE_DAYS.includes(days)) return NextResponse.json({ error: "Choose how long the link lasts" }, { status: 400 });
	return NextResponse.json({ token: await createInvite(db, event.id, user.id, days) });
}
