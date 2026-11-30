/** What the owner does to a booking, shared by the Bookings screen and the API. */
import { getDb } from "@/db";
import { cancelBooking } from "./bookings";
import { markBookingEvent } from "./events";
import { notifyWaitlist } from "./guards";
import { sendBookingChange } from "./notices";
import { syncBookingToCalendars } from "./sync";
import type { Booking } from "./bookings-types";

/** False when the booking was no longer confirmed: only the call that cancels it tells the guest. */
export async function cancelByOwner(env: CloudflareEnv, booking: Booking, reason: string, origin: string): Promise<boolean> {
	const text = reason.trim().slice(0, 500);
	if (!(await cancelBooking(getDb(env), booking, text))) return false;
	await markBookingEvent(env, booking, "canceled");
	await syncBookingToCalendars(env, booking, "remove");
	await sendBookingChange(env, booking, { kind: "canceled", by: "host", publicOrigin: origin, reason: text });
	await notifyWaitlist(env, booking, origin);
	return true;
}
