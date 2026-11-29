export type BookingPrice = { provider: "stripe"; amount: number; currency: "brl" | "usd" | "eur" };
export type Payment = typeof import("@/db/schema").bookingPayments.$inferSelect;
export type PaymentProvider = "stripe" | "hotmart" | "ticto";
export type PaymentNet = { fetch?: typeof fetch };
export type StripeConfig = { secretKey: string; webhookSecret: string; live: boolean };
export type StripeSession = { id: string; url?: string; client_reference_id?: string; amount_total?: number; currency?: string; payment_status?: string; status?: string; livemode?: boolean; metadata?: { booking_id?: string } };
export type StripeEvent = { id: string; type: string; created: number; livemode: boolean; data: { object: StripeSession } };
