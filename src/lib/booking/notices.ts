import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { sendEmail } from "@/lib/email/send";
import { buildBookingCalendarFile } from "./confirmation-utils";
import { findHostMailbox } from "./confirmation";
import { buildNotice } from "./notices-utils";
import type { Booking } from "./bookings-types";
import { getNotifyMap } from "./notify";
import { assignedHost } from "@/lib/booking/teams";

/** Where the guest's secret link points. */
export function manageUrl(env: CloudflareEnv, requestOrigin: string, token: string): string {
	return `${(env.APP_URL?.trim() || requestOrigin).replace(/\/+$/, "")}/book/manage/${token}`;
}

/**
 * Tells the guest, and the host when the guest made the change, from the host's own mailbox. Never throws:
 * the change already stands.
 */
export async function sendBookingChange(env: CloudflareEnv, booking: Booking, change: { kind: "canceled" | "rescheduled" | "declined" | "pending"; by: "guest" | "host"; publicOrigin: string; manageLink?: string; reason?: string }): Promise<void> {
	try {
		const mailbox = await findHostMailbox(env, booking.userId);
		if (!mailbox) {
			console.warn("Booking notice skipped: the owner has no personal mailbox", { bookingId: booking.id });
			return;
		}
		const [host] = await getDb(env).select({ name: users.name }).from(users).where(eq(users.id, booking.userId)).limit(1);
		const content = {
			kind: change.kind,
			by: change.by,
			eventName: booking.eventName,
			hostName: (await assignedHost(getDb(env), booking.id))?.name ?? host?.name ?? "",
			guestName: booking.guestName,
			guestEmail: booking.guestEmail,
			location: booking.location,
			startsAt: booking.startsAt,
			endsAt: booking.endsAt,
			timeZone: booking.timeZone,
			reason: change.reason ?? "",
			manageLink: change.manageLink,
		};
		const settings = (await getNotifyMap(getDb(env), [booking.eventId])).get(booking.eventId);
		const send = async (to: "guest" | "host") => {
			const { subject, text } = buildNotice({ ...content, to, locale: booking.locale }, settings);
			// The same UID as the confirmation's file, so the calendar app updates the entry it already has.
			const attachments = to === "guest" && change.kind === "rescheduled"
				? [{ filename: "invite.ics", type: "text/calendar; charset=utf-8", content: buildBookingCalendarFile({ title: `${booking.eventName} (${content.hostName})`, description: text, location: booking.location, startsAt: booking.startsAt, endsAt: booking.endsAt, uid: booking.id }) }]
				: undefined;
			await sendEmail(env, { userId: booking.userId, mailboxId: mailbox.id, from: mailbox.address, to: to === "guest" ? booking.guestEmail : mailbox.address, subject, text, attachments, scheduledAt: new Date(Date.now() + 5_000), publicOrigin: change.publicOrigin });
		};
		await send("guest").catch((error) => console.error("Booking notice to the guest failed", { bookingId: booking.id, error }));
		// The owner hears of what the guest did, and of a request waiting for them.
		if (change.by === "guest" || change.kind === "pending") await send("host");
	} catch (error) {
		console.error("Booking notice failed", { bookingId: booking.id, error });
	}
}
