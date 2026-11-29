import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { readRawBody } from "@/lib/http/request";
import { sendPushContent } from "@/lib/push/server";
import { stripeConfig } from "@/lib/booking/payments/stripe";
import { verifyStripeSignature } from "@/lib/booking/payments/utils";
import { acceptStripePayment, expireBookingPayments } from "@/lib/booking/payments/service";
import { fulfillPaidBooking } from "@/lib/booking/payments/fulfill";
import type { StripeEvent } from "@/lib/booking/payments/types";

export async function POST(request: Request) {
	const env = getEnv();
	const config = await stripeConfig(env);
	if (!config) return NextResponse.json({ error: "Not configured" }, { status: 503 });
	let raw: string;
	try { raw = new TextDecoder("utf-8", { fatal: true }).decode(await readRawBody(request, 256 * 1024)); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
	if (!await verifyStripeSignature(raw, request.headers.get("stripe-signature") ?? "", config.webhookSecret)) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
	let event: StripeEvent;
	try { event = JSON.parse(raw) as StripeEvent; } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
	if (!event || typeof event.id !== "string" || event.livemode !== config.live || !event.data?.object) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
	if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) return NextResponse.json({ received: true });
	const result = await acceptStripePayment(env, event.data.object, config.live);
	if (result?.late) {
		await expireBookingPayments(env);
		const [booking] = await getDb(env).select({ userId: bookings.userId }).from(bookings).where(eq(bookings.id, result.bookingId)).limit(1);
		if (booking) await sendPushContent(env, [booking.userId], { title: "Pagamento após o prazo", body: "O horário não foi confirmado. Confira o pagamento no Stripe e providencie o atendimento ou reembolso manual.", tag: `payment:${result.bookingId}`, url: "/calendar/bookings" }).catch(() => undefined);
	} else if (result) await fulfillPaidBooking(env, result.bookingId, (env.APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, ""));
	return NextResponse.json({ received: true });
}
