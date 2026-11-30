import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingMessages, users } from "@/db/schema";
import { open } from "@/lib/aws/secret-box";
import { integrationKey } from "../secret-key";
import { claimPaidBooking } from "./service";
import { syncNewBooking } from "../sync";
import { sendBookingConfirmation } from "../confirmation";
import { manageUrl, sendBookingChange } from "../notices";
import { markBookingEvent } from "../events";
import type { BookingEventRecord } from "../types";
import { assignedHost } from "@/lib/booking/teams";

/** Booking CAS ensures one confirmation even when multiple paid notifications arrive concurrently. */
export async function fulfillPaidBooking(env: CloudflareEnv, bookingId: string, origin: string): Promise<void> {
	const claimed = await claimPaidBooking(env, bookingId);
	if (!claimed) return;
	const { booking, payment } = claimed;
	const db = getDb(env);
	const key = `${booking.id}|payment`;
	await db.insert(bookingMessages).values({ key, bookingId }).onConflictDoNothing();
	await markBookingEvent(env, booking, "paid");
	try {
		if (payment.approval) await sendBookingChange(env, booking, { kind: "pending", by: "guest", publicOrigin: origin });
		else {
			const token = await open(payment.confirmationToken, await integrationKey(env));
			if (!token) throw new Error("A chave do link da reserva não pôde ser aberta");
			const link = await syncNewBooking(env, booking.id);
			const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, booking.userId)).limit(1);
			const event = { id: booking.eventId, userId: booking.userId, name: booking.eventName, location: link || booking.location, timeZone: booking.timeZone, description: "" } as BookingEventRecord;
			const sent = await sendBookingConfirmation(env, { event, hostName: (await assignedHost(getDb(env), booking.id))?.name ?? host?.name ?? "", guestName: booking.guestName, guestEmail: booking.guestEmail, notes: booking.details, startsAt: booking.startsAt.toISOString(), endsAt: booking.endsAt.toISOString(), locale: booking.locale, publicOrigin: origin, uid: booking.id, manageLink: manageUrl(env, origin, token) });
			if (!sent) throw new Error("Confirmation failed");
			await markBookingEvent(env, booking, "created");
		}
		await db.update(bookingMessages).set({ status: "sent" }).where(eq(bookingMessages.key, key));
	} catch {
		await db.update(bookingMessages).set({ status: "failed", error: "Pagamento recebido; falhou o envio da confirmação. Confira a reserva e contate o cliente." }).where(eq(bookingMessages.key, key));
	}
}
