import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { availableBookingSlots } from "@/lib/booking/availability";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { loadPublicBookingEvent } from "../../../public/booking/[eventId]/utils";
import type { BookingEventRouteContext } from "../types";

/** The free times of one of the user's own types, for booking on a client's behalf. */
export async function GET(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const found = await loadPublicBookingEvent((await params).eventId);
	if (!found || found.event.userId !== user.id) return NextResponse.json({ error: "Booking event not found" }, { status: 404 });
	return NextResponse.json({ slots: await availableBookingSlots(env, found.event, undefined, [], true) });
}
