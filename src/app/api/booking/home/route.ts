import { and, eq, gte, like, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents, calendarEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { BOOKED_PREFIX, summarizeBookings } from "@/lib/booking/home-utils";
import { ensureBookingUsername } from "@/lib/booking/username";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** The numbers of the calendar's home panel, for the signed-in user only. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const db = getDb(env);
	const now = new Date();
	const since = new Date(now.getTime() - 30 * 86_400_000);
	const rows = await db
		.select({ id: calendarEvents.id, title: calendarEvents.title, description: calendarEvents.description, startsAt: calendarEvents.startsAt, createdAt: calendarEvents.createdAt })
		.from(calendarEvents)
		.where(and(eq(calendarEvents.userId, user.id), like(calendarEvents.description, `${BOOKED_PREFIX}%`), or(gte(calendarEvents.startsAt, now), gte(calendarEvents.createdAt, since))))
		.limit(1000);
	const types = await db.select({ enabled: bookingEvents.enabled }).from(bookingEvents).where(eq(bookingEvents.userId, user.id));
	return NextResponse.json({
		...summarizeBookings(rows, now),
		types: types.length,
		activeTypes: types.filter((type) => type.enabled).length,
		username: await ensureBookingUsername(env, user.id, user.email),
	});
}
