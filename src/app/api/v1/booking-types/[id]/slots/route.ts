import { NextResponse } from "next/server";
import { parseLimit } from "@/lib/api/query-params";
import { authorizeBookingKey } from "@/lib/booking/api-auth";
import { queryFreeSlots } from "@/lib/booking/query";
import { getEnv } from "@/lib/cloudflare";
import type { SlotsApiContext } from "./types";

/** Free times as a guest would see them, up to 90 days ahead. */
export async function GET(request: Request, { params }: SlotsApiContext) {
	const env = getEnv();
	const access = await authorizeBookingKey(env, request, "bookings:read");
	if (access.error) return access.error;
	const slots = await queryFreeSlots(env, access.userId, (await params).id, parseLimit(new URL(request.url).searchParams.get("days"), 14, 90));
	return slots ? NextResponse.json({ slots }) : NextResponse.json({ error: "Booking type not found" }, { status: 404 });
}
