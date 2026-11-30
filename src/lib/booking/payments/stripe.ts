/** Stripe Checkout: hosted card collection; secrets and card details never reach the booking page. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { open, seal } from "@/lib/aws/secret-box";
import { readValues, writeValue } from "../rules";
import { integrationKey } from "../secret-key";
import type { Booking } from "../bookings-types";
import type { BookingPrice, PaymentNet, StripeConfig, StripeSession } from "./types";

const KEY = "payment-app:stripe";
export class PaymentError extends Error {}

export async function stripeConfig(env: CloudflareEnv): Promise<StripeConfig | null> {
	const saved = (await readValues(getDb(env), [KEY])).get(KEY) as { sealed?: string } | undefined;
	if (!saved?.sealed) return null;
	const plain = await open(saved.sealed, await integrationKey(env));
	if (!plain) throw new PaymentError("unreadable_key");
	return JSON.parse(plain) as StripeConfig;
}

export async function stripeRequest(config: StripeConfig, path: string, method: "GET" | "POST", body?: URLSearchParams, idempotencyKey?: string, net: PaymentNet = {}): Promise<Response> {
	return (net.fetch ?? fetch)(`https://api.stripe.com/v1${path}`, { method, redirect: "error", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${config.secretKey}`, "Stripe-Version": "2026-11-18.endive", ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) }, body: body?.toString() }).catch(() => { throw new PaymentError("unreachable"); });
}

export async function saveStripeConfig(env: CloudflareEnv, userId: string, secretKey: unknown, webhookSecret: unknown, net: PaymentNet = {}): Promise<boolean> {
	if (typeof secretKey !== "string" || !/^(sk|rk)_(test|live)_[A-Za-z0-9]{12,250}$/.test(secretKey.trim()) || typeof webhookSecret !== "string" || !/^whsec_[A-Za-z0-9]{10,250}$/.test(webhookSecret.trim())) return false;
	const config = { secretKey: secretKey.trim(), webhookSecret: webhookSecret.trim(), live: secretKey.trim().includes("_live_") };
	const response = await stripeRequest(config, "/balance", "GET", undefined, undefined, net);
	if (!response.ok) throw new PaymentError("permission");
	await writeValue(getDb(env), KEY, userId, { sealed: await seal(JSON.stringify(config), await integrationKey(env)) });
	return true;
}

export const removeStripeConfig = (env: CloudflareEnv) => getDb(env).delete(bookingRules).where(eq(bookingRules.key, KEY));

export async function createStripeCheckout(config: StripeConfig, booking: Booking, price: BookingPrice, origin: string, expiresAt: Date, net: PaymentNet = {}): Promise<StripeSession> {
	const body = new URLSearchParams({ mode: "payment", "payment_method_types[0]": "card", "line_items[0][price_data][currency]": price.currency, "line_items[0][price_data][unit_amount]": String(price.amount), "line_items[0][price_data][product_data][name]": booking.eventName.slice(0, 120), "line_items[0][quantity]": "1", client_reference_id: booking.id, "metadata[booking_id]": booking.id, customer_email: booking.guestEmail, expires_at: String(Math.floor(expiresAt.getTime() / 1000)), success_url: `${origin}/payment/stripe?result=success&session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/payment/stripe?result=cancel` });
	const response = await stripeRequest(config, "/checkout/sessions", "POST", body, `booking:${booking.id}`, net);
	const data = await response.json().catch(() => null) as StripeSession | null;
	if (!response.ok || !data?.id || !data.url) throw new PaymentError(response.status >= 400 && response.status < 500 ? "checkout_rejected" : "unreachable");
	const url = new URL(data.url);
	if (url.origin !== "https://checkout.stripe.com" || url.username || url.password) throw new PaymentError("checkout_rejected");
	return data;
}
