import { NextResponse } from "next/server";
import { authorizeBookingKey } from "@/lib/booking/api-auth";
import { queryBookingTypes } from "@/lib/booking/query";
import { getEnv } from "@/lib/cloudflare";

export async function GET(request: Request) {
	const env = getEnv();
	const access = await authorizeBookingKey(env, request, "bookings:read");
	return access.error ?? NextResponse.json({ bookingTypes: await queryBookingTypes(env, access.userId) });
}
