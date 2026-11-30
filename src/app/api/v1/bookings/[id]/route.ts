import { NextResponse } from "next/server";
import { authorizeBookingKey } from "@/lib/booking/api-auth";
import { publicBooking } from "@/lib/booking/public-record";
import { ownedBooking } from "@/lib/booking/query";
import { getEnv } from "@/lib/cloudflare";
import type { BookingApiContext } from "./types";

export async function GET(request: Request, { params }: BookingApiContext) {
	const env = getEnv();
	const access = await authorizeBookingKey(env, request, "bookings:read");
	if (access.error) return access.error;
	const booking = await ownedBooking(env, access.userId, (await params).id);
	return booking ? NextResponse.json({ booking: publicBooking(booking) }) : NextResponse.json({ error: "Booking not found" }, { status: 404 });
}
