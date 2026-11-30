/** What happens to a booking, told to the owner's own webhooks. Only the ones who picked the event receive it. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { queueWebhooks } from "@/lib/email/webhooks";
import { publicBooking } from "./public-record";
import type { BookingWebhookKind } from "./webhooks-types";

export async function notifyBookingWebhooks(env: CloudflareEnv, bookingId: string, kind: BookingWebhookKind): Promise<void> {
	try {
		const [booking] = await getDb(env).select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
		// Queued rather than sent here: a guest booking must not wait for someone's server to answer.
		if (booking) await queueWebhooks(env, booking.userId, `booking.${kind}`, publicBooking(booking));
	} catch (error) {
		console.error("Booking webhooks were not queued", { bookingId, kind, error });
	}
}
