import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingPayments, bookings } from "@/db/schema";
import { getEnv } from "@/lib/cloudflare";
import { getOptions } from "@/lib/booking/options";

/** The unguessable Checkout session identifies the return, but only a verified webhook proves payment. */
export async function GET(request: Request) {
	const session = new URL(request.url).searchParams.get("session_id") ?? "";
	const headers = { "Cache-Control": "no-store" };
	if (!/^cs_[a-zA-Z0-9_]{12,240}$/.test(session)) return NextResponse.json({ status: "unavailable" }, { status: 400, headers });
	const db = getDb(getEnv());
	const [row] = await db.select({ payment: bookingPayments, booking: bookings }).from(bookingPayments).innerJoin(bookings, eq(bookings.id, bookingPayments.bookingId)).where(and(eq(bookingPayments.provider, "stripe"), eq(bookingPayments.providerId, session))).limit(1);
	if (!row) return NextResponse.json({ status: "unavailable" }, { status: 404, headers });
	if (["expired", "failed", "late_paid"].includes(row.payment.status) || row.booking.status === "canceled") return NextResponse.json({ status: "unavailable" }, { headers });
	if (row.payment.status !== "paid") return NextResponse.json({ status: "pending" }, { headers });
	if (row.booking.status !== "confirmed") return NextResponse.json({ status: "awaitingApproval" }, { headers });
	return NextResponse.json({ status: "paid", thankYouUrl: (await getOptions(db, row.booking.eventId)).thankYouUrl || "" }, { headers });
}
