import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { listBookings, messagesOf } from "@/lib/booking/bookings";
import type { BookingListItem } from "@/lib/booking/bookings-types";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** The signed-in user's bookings, newest meeting first. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const rows = await listBookings(getDb(env), user.id);
	const messages = await messagesOf(getDb(env), rows.map((row) => row.id));
	const items: BookingListItem[] = rows.map((row) => {
		let guestEmails: string[] = [];
		try { guestEmails = JSON.parse(row.guestEmails) as string[]; } catch { /* kept empty */ }
		return { id: row.id, eventName: row.eventName, guestName: row.guestName, guestEmail: row.guestEmail, guestEmails, phone: row.phone, details: row.details, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), status: row.status, cancelReason: row.cancelReason, createdAt: row.createdAt.toISOString(), messages: messages.get(row.id) ?? [] };
	});
	return NextResponse.json({ bookings: items });
}
