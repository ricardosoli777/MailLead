import { NextResponse } from "next/server";
import { authorizeBookingKey } from "@/lib/booking/api-auth";
import { cancelByOwner } from "@/lib/booking/owner-actions";
import { ownedBooking } from "@/lib/booking/query";
import { getEnv } from "@/lib/cloudflare";
import type { BookingApiContext } from "../types";

/** Cancels a confirmed booking and tells the guest. Repeating the call does nothing and sends nothing. */
export async function POST(request: Request, { params }: BookingApiContext) {
	const env = getEnv();
	const access = await authorizeBookingKey(env, request, "bookings:write");
	if (access.error) return access.error;
	const booking = await ownedBooking(env, access.userId, (await params).id);
	if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
	if (booking.status === "canceled") return NextResponse.json({ canceled: true, alreadyCanceled: true });
	const body = await request.json().catch(() => null) as { reason?: unknown } | null;
	const origin = (env.APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
	if (!(await cancelByOwner(env, booking, typeof body?.reason === "string" ? body.reason : "", origin))) return NextResponse.json({ error: "Only a confirmed booking can be canceled" }, { status: 409 });
	return NextResponse.json({ canceled: true });
}
