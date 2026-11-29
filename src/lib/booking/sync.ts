/** One entry point for reservation integrations. Each provider failure leaves the local booking intact. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { updateExternalCalendar } from "./external";
import { hasProviderConnection } from "./provider-oauth";
import { syncBookingToGoogle as googleSync } from "./google-sync";
import { syncBookingProvider } from "./provider-sync";
import type { Booking } from "./bookings-types";
import type { ExternalNet } from "./external-types";

export async function syncBookingToCalendars(env: CloudflareEnv, booking: Booking, action: "create" | "move" | "remove", net: ExternalNet = {}) {
	const zoom = await syncBookingProvider(env, "zoom", booking, action, net);
	const microsoft = await syncBookingProvider(env, "microsoft", zoom ? { ...booking, location: zoom } : booking, action, net);
	const google = await googleSync(env, microsoft || zoom ? { ...booking, location: microsoft || zoom || booking.location } : booking, action, net);
	if (await hasProviderConnection(env, "microsoft", booking.userId)) await updateExternalCalendar(env, booking.userId, "microsoft", { refresh: true }, net).catch(() => undefined);
	return google || microsoft || zoom;
}

export async function syncNewBooking(env: CloudflareEnv, bookingId: string, net: ExternalNet = {}) {
	const [booking] = await getDb(env).select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
	return booking ? syncBookingToCalendars(env, booking, "create", net) : null;
}
