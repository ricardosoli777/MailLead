/** One entry point for reservation integrations. Each provider failure leaves the local booking intact. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { updateExternalCalendar } from "./external";
import { hasProviderConnection } from "./provider-oauth";
import { syncBookingToGoogle as googleSync } from "./google-sync";
import { syncBookingProvider } from "./provider-sync";
import { assignedHost } from "./teams";
import type { Booking } from "./bookings-types";
import type { ExternalNet } from "./external-types";

export async function syncBookingToCalendars(env: CloudflareEnv, record: Booking, action: "create" | "move" | "remove", net: ExternalNet = {}) {
	// Given out by rotation, the meeting and its video link live in that host's connected accounts.
	const host = await assignedHost(getDb(env), record.id);
	const booking = host ? { ...record, userId: host.id } : record;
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
