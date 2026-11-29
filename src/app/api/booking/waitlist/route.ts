import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { inArray } from "drizzle-orm";
import { bookingEvents } from "@/db/schema";
import { listWaitlist, removeWaitlist } from "@/lib/booking/guards";

/** Who is waiting for a place, per booking type. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const db = getDb(env);
	const entries = await listWaitlist(db, user.id);
	const ids = [...new Set(entries.map((entry) => entry.eventId))];
	const names = new Map((ids.length ? await db.select({ id: bookingEvents.id, name: bookingEvents.name }).from(bookingEvents).where(inArray(bookingEvents.id, ids)) : []).map((row) => [row.id, row.name]));
	return NextResponse.json({ entries: entries.map((entry) => ({ ...entry, eventName: names.get(entry.eventId) ?? "" })) });
}

export async function DELETE(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const key = new URL(request.url).searchParams.get("key") ?? "";
	if (!(await removeWaitlist(getDb(env), user.id, key))) return NextResponse.json({ error: "Not found" }, { status: 404 });
	return NextResponse.json({ done: true });
}
