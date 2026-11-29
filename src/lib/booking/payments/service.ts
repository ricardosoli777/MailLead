import { and, eq, inArray, lte, notExists, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingPayments, bookings, calendarEvents } from "@/db/schema";
import { seal } from "@/lib/aws/secret-box";
import { isMissingTableError } from "@/lib/database-errors";
import { calendarIdsOf, stillInCalendar } from "../bookings";
import { integrationKey } from "../secret-key";
import { createStripeCheckout, PaymentError, stripeConfig } from "./stripe";
import type { BookingPrice, PaymentNet, StripeSession } from "./types";

export const PAYMENT_HOLD_MINUTES = 31;

/** Payment owns the existing calendar rows while pending; they already enforce simultaneous seat limits. */
export async function startBookingPayment(env: CloudflareEnv, bookingId: string, token: string, price: BookingPrice, origin: string, approval: boolean, net: PaymentNet = {}, now = Date.now()) {
	const db = getDb(env);
	const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
	if (!booking || booking.status !== "awaiting_payment") throw new PaymentError("invalid_booking");
	const expiresAt = new Date(Math.floor(now / 1000) * 1000 + PAYMENT_HOLD_MINUTES * 60_000);
	if (booking.startsAt.getTime() <= expiresAt.getTime()) throw new PaymentError("too_soon");
	await db.insert(bookingPayments).values({ bookingId, provider: "stripe", amount: price.amount, currency: price.currency, expiresAt, confirmationToken: await seal(token, await integrationKey(env)), approval });
	try {
		const config = await stripeConfig(env);
		if (!config) throw new PaymentError("not_configured");
		const session = await createStripeCheckout(config, booking, price, origin, expiresAt, net);
		await db.update(bookingPayments).set({ providerId: session.id, updatedAt: new Date(now) }).where(eq(bookingPayments.bookingId, bookingId));
		return session.url!;
	} catch (failure) {
		// A timed-out Checkout creation can still exist at Stripe: keep the slot until its expiry.
		const known = failure instanceof PaymentError && ["not_configured", "checkout_rejected", "unreadable_key"].includes(failure.message);
		await db.update(bookingPayments).set({ ...(known ? { status: "failed" as const } : {}), error: failure instanceof PaymentError ? failure.message : "unreachable" }).where(eq(bookingPayments.bookingId, bookingId));
		if (known) await expireBookingPayments(env, new Date(now));
		throw failure;
	}
}

/** Claims first, then releases calendar rows. A concurrent payment can win only before that claim. */
export async function expireBookingPayments(env: CloudflareEnv, now = new Date()): Promise<number> {
	const db = getDb(env);
	try {
		const due = await db.select().from(bookingPayments).where(and(eq(bookingPayments.status, "pending"), lte(bookingPayments.expiresAt, now))).orderBy(bookingPayments.expiresAt).limit(50);
		let total = 0;
		for (const payment of due) {
			const changed = await db.update(bookingPayments).set({ status: "expired", updatedAt: now }).where(and(eq(bookingPayments.bookingId, payment.bookingId), eq(bookingPayments.status, "pending"))).returning();
			if (!changed.length) continue;
			total++;
		}
		// Also completes a previous run interrupted after claiming expiry.
		const lapsed = await db.select({ booking: bookings }).from(bookings).innerJoin(bookingPayments, eq(bookingPayments.bookingId, bookings.id)).where(and(inArray(bookingPayments.status, ["expired", "failed", "late_paid"]), eq(bookings.status, "awaiting_payment"))).limit(50);
		for (const { booking } of lapsed) {
			const ids = calendarIdsOf(booking);
			// Delete while still awaiting payment, then close: restart after a crash is harmless.
			if (ids.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, ids));
			await db.update(bookings).set({ status: "canceled", cancelReason: "Pagamento não concluído dentro do prazo", updatedAt: now }).where(and(eq(bookings.id, booking.id), eq(bookings.status, "awaiting_payment")));
		}
		const paymentExists = db.select({ id: bookingPayments.bookingId }).from(bookingPayments).where(eq(bookingPayments.bookingId, bookings.id));
		const orphans = await db.select().from(bookings).where(and(eq(bookings.status, "awaiting_payment"), lte(bookings.createdAt, new Date(now.getTime() - PAYMENT_HOLD_MINUTES * 60_000)), notExists(paymentExists))).limit(50);
		for (const booking of orphans) {
			const ids = calendarIdsOf(booking);
			if (ids.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, ids));
			await db.update(bookings).set({ status: "canceled", cancelReason: "Pagamento não iniciado dentro do prazo", updatedAt: now }).where(and(eq(bookings.id, booking.id), eq(bookings.status, "awaiting_payment")));
		}
		return total;
	} catch (failure) { if (isMissingTableError(failure)) return 0; throw failure; }
}

/** Must only be called with a verified Stripe payload. Amount, currency, mode and booking are matched again. */
export async function acceptStripePayment(env: CloudflareEnv, session: StripeSession, live: boolean, now = new Date()): Promise<{ bookingId: string; late: boolean } | null> {
	const db = getDb(env);
	const id = session.client_reference_id;
	if (!id || session.metadata?.booking_id !== id || session.payment_status !== "paid" || session.status !== "complete" || session.livemode !== live) return null;
	const [payment] = await db.select().from(bookingPayments).where(eq(bookingPayments.bookingId, id)).limit(1);
	if (!payment || payment.provider !== "stripe" || (payment.providerId && payment.providerId !== session.id) || session.amount_total !== payment.amount || session.currency !== payment.currency) return null;
	if (payment.status === "paid" || payment.status === "late_paid") return { bookingId: id, late: payment.status === "late_paid" };
	// A late payment is recorded for manual refund/reconciliation, never reclaims a slot already freed.
	const late = payment.status !== "pending" || payment.expiresAt.getTime() <= now.getTime();
	const changed = await db.update(bookingPayments).set({ providerId: session.id, status: late ? "late_paid" : "paid", updatedAt: now }).where(and(eq(bookingPayments.bookingId, id), eq(bookingPayments.status, payment.status), eq(bookingPayments.amount, session.amount_total))).returning();
	if (!changed.length) return null;
	return { bookingId: id, late };
}

/** A successful return URL is never accepted as evidence of payment. */
export async function claimPaidBooking(env: CloudflareEnv, bookingId: string, now = new Date()) {
	const db = getDb(env);
	const [payment] = await db.select().from(bookingPayments).where(and(eq(bookingPayments.bookingId, bookingId), eq(bookingPayments.status, "paid"))).limit(1);
	if (!payment) return null;
	const [existing] = await db.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.status, "awaiting_payment"))).limit(1);
	if (existing && (existing.startsAt.getTime() <= now.getTime() || !await stillInCalendar(db, existing))) {
		await db.update(bookingPayments).set({ status: "late_paid", error: "Horário removido antes da confirmação; confira o pagamento e reembolse se necessário.", updatedAt: now }).where(and(eq(bookingPayments.bookingId, bookingId), eq(bookingPayments.status, "paid")));
		await expireBookingPayments(env, now);
		return null;
	}
	const [booking] = await db.update(bookings).set({ status: payment.approval ? "pending" : "confirmed", updatedAt: now }).where(and(eq(bookings.id, bookingId), eq(bookings.status, "awaiting_payment"), sql`${bookings.startsAt} > ${Math.floor(now.getTime() / 1000)}`)).returning();
	return booking ? { booking, payment } : null;
}
