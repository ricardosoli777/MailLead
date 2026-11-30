import { NextResponse } from "next/server";
import { parseLimit } from "@/lib/api/query-params";
import { authorizeBookingKey } from "@/lib/booking/api-auth";
import { BOOKING_STATUSES, queryBookings } from "@/lib/booking/query";
import { getEnv } from "@/lib/cloudflare";

/** The key owner's bookings, newest meeting first. `from` is included and `to` is not. */
export async function GET(request: Request) {
	const env = getEnv();
	const access = await authorizeBookingKey(env, request, "bookings:read");
	if (access.error) return access.error;
	const params = new URL(request.url).searchParams;
	const status = params.get("status");
	if (status && !(BOOKING_STATUSES as readonly string[]).includes(status)) return NextResponse.json({ error: `status must be one of: ${BOOKING_STATUSES.join(", ")}` }, { status: 400 });
	const dates: { from?: Date; to?: Date } = {};
	for (const name of ["from", "to"] as const) {
		const value = params.get(name);
		if (!value) continue;
		const date = new Date(value);
		// A filter silently dropped would answer with more than was asked for.
		if (Number.isNaN(date.getTime())) return NextResponse.json({ error: `${name} must be an ISO 8601 date` }, { status: 400 });
		dates[name] = date;
	}
	return NextResponse.json({ bookings: await queryBookings(env, access.userId, { ...dates, status: (status || undefined) as (typeof BOOKING_STATUSES)[number] | undefined, limit: parseLimit(params.get("limit"), 50, 200) }) });
}
