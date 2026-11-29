import type { BookingPrice } from "./types";

/** All supported currencies use two decimal places; amounts are always integer minor units. */
export function readBookingPrice(input: unknown): BookingPrice | null {
	if (!input || typeof input !== "object") return null;
	const value = input as Record<string, unknown>;
	return value.provider === "stripe" && Number.isSafeInteger(value.amount) && Number(value.amount) >= 100 && Number(value.amount) <= 100_000_000 && ["brl", "usd", "eur"].includes(String(value.currency))
		? { provider: "stripe", amount: Number(value.amount), currency: value.currency as BookingPrice["currency"] } : null;
}

/** Verify raw-body HMAC and timestamp before parsing an untrusted webhook. */
export async function verifyStripeSignature(raw: string, header: string, secret: string, now = Date.now()): Promise<boolean> {
	if (raw.length > 256 * 1024 || header.length > 4096 || !secret) return false;
	const fields = header.split(",").map((part) => part.trim().split("="));
	const stamps = fields.filter(([key]) => key === "t");
	if (stamps.length !== 1 || !/^\d{10}$/.test(stamps[0][1] ?? "")) return false;
	const timestamp = stamps[0][1];
	if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	for (const [name, signature] of fields) {
		if (name !== "v1" || !/^[a-f0-9]{64}$/.test(signature ?? "")) continue;
		const bytes = Uint8Array.from(signature.match(/../g)!, (hex) => parseInt(hex, 16));
		if (await crypto.subtle.verify("HMAC", key, bytes, encoder.encode(`${timestamp}.${raw}`))) return true;
	}
	return false;
}
