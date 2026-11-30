import { runFormCampaigns } from "./form-campaigns";
import { runSmsReminders } from "./sms";
/**
 * Reminders before a booking and the thank-you after it, from the five-minute cron. Each message is claimed by
 * inserting its row in booking_messages first, so overlapping runs never send it twice; a canceled booking, or one
 * the host removed from the calendar, gets nothing.
 */
import { and, eq, gt, inArray, like, lte, notExists, or } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingMessages, bookings, users } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { sendEmail } from "@/lib/email/send";
import { declineBookings, stillInCalendar } from "./bookings";
import { markBookingEvent } from "./events";
import { COMPLETED_AFTER_HOURS, doneKey } from "./events-utils";
import { pruneCodes } from "./guards";
import { sendBookingChange } from "./notices";
import { findHostMailbox } from "./confirmation";
import { getNotifyMap } from "./notify";
import { buildFollowUp, buildReminder, dueReminder, followUpDue, followUpKey, reminderKey } from "./notify-utils";
import type { Booking } from "./bookings-types";
import { assignedHost } from "@/lib/booking/teams";

const MAX_PER_RUN = 50;
const WEEK_SECONDS = 7 * 86_400;

async function claim(db: ReturnType<typeof getDb>, key: string, bookingId: string): Promise<boolean> {
	const rows = await db.insert(bookingMessages).values({ key, bookingId }).onConflictDoNothing().returning({ key: bookingMessages.key });
	return rows.length === 1;
}

/** Meetings over for a day count as held, once, unless canceled, marked absent or removed from the calendar. */
async function concludeBookings(env: CloudflareEnv, db: ReturnType<typeof getDb>, now: Date) {
	if (!env.MARKETING_DB) return;
	const latest = now.getTime() - COMPLETED_AFTER_HOURS * 3_600_000;
	const marked = db.select({ key: bookingMessages.key }).from(bookingMessages).where(and(eq(bookingMessages.bookingId, bookings.id), like(bookingMessages.key, "%|d")));
	const rows = await db.select().from(bookings).where(and(eq(bookings.status, "confirmed"), lte(bookings.endsAt, new Date(latest)), gt(bookings.endsAt, new Date(latest - 3 * 86_400_000)), notExists(marked)))
		.orderBy(bookings.endsAt).limit(MAX_PER_RUN);
	for (const booking of rows) {
		if (!(await claim(db, doneKey(booking.id), booking.id))) continue;
		if (await stillInCalendar(db, booking)) await markBookingEvent(env, booking, "completed", now.getTime());
		await db.update(bookingMessages).set({ status: "sent" }).where(eq(bookingMessages.key, doneKey(booking.id)));
	}
}

export async function runBookingReminders(env: CloudflareEnv, now = new Date()): Promise<number> {
	const db = getDb(env);
	try { await runFormCampaigns(env, now.getTime()); } catch (error) { console.error("Calendar campaigns deferred", error); }
	try { await runSmsReminders(env, now); } catch (error) { console.error("SMS reminders deferred", error); }
	const seconds = Math.floor(now.getTime() / 1000);
	let candidates: Booking[];
	try {
		// A request still waiting when its time comes is turned down, so the guest is not left without an answer.
		for (const lapsed of await declineBookings(db, lte(bookings.startsAt, new Date(now.getTime())), "Sem aprovação a tempo")) {
			await markBookingEvent(env, lapsed, "declined");
			await sendBookingChange(env, lapsed, { kind: "declined", by: "host", publicOrigin: env.APP_URL?.trim() ?? "" });
		}
		await pruneCodes(db, now);
		await concludeBookings(env, db, now);
		candidates = await db.select().from(bookings).where(and(eq(bookings.status, "confirmed"), or(
			and(gt(bookings.startsAt, new Date(now.getTime())), lte(bookings.startsAt, new Date((seconds + WEEK_SECONDS + 3600) * 1000))),
			and(lte(bookings.endsAt, new Date(now.getTime())), gt(bookings.endsAt, new Date((seconds - 4 * 86_400) * 1000))),
		))).orderBy(bookings.startsAt).limit(500);
	} catch (error) {
		if (isMissingTableError(error)) return 0;
		throw error;
	}
	if (!candidates.length) return 0;
	const notify = await getNotifyMap(db, [...new Set(candidates.map((row) => row.eventId))]);
	const hostNames = new Map((await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...new Set(candidates.map((row) => row.userId))]))).map((row) => [row.id, row.name]));
	let sent = 0;
	for (const booking of candidates) {
		if (sent >= MAX_PER_RUN) break;
		const settings = notify.get(booking.eventId);
		if (!settings) continue;
		const minutes = dueReminder(booking, settings.reminders, now);
		const kind = minutes !== null ? "reminder" : followUpDue(booking, settings.followUpHours, now) ? "followUp" : null;
		if (!kind) continue;
		// A meeting the host removed by hand is over for the guest as well.
		if (kind === "reminder" && !(await stillInCalendar(db, booking))) continue;
		const key = kind === "reminder" ? reminderKey(booking, minutes!) : followUpKey(booking);
		if (!(await claim(db, key, booking.id))) continue;
		sent++;
		try {
			const mailbox = await findHostMailbox(env, booking.userId);
			if (!mailbox) throw new Error("The owner has no personal mailbox");
			const content = { locale: booking.locale, eventName: booking.eventName, hostName: (await assignedHost(db, booking.id))?.name ?? hostNames.get(booking.userId) ?? "", guestName: booking.guestName, location: booking.location, startsAt: booking.startsAt, endsAt: booking.endsAt, timeZone: booking.timeZone };
			const { subject, text } = kind === "reminder" ? buildReminder(content, settings) : buildFollowUp(content, settings);
			await sendEmail(env, { userId: booking.userId, mailboxId: mailbox.id, from: mailbox.address, to: booking.guestEmail, subject, text });
			await db.update(bookingMessages).set({ status: "sent" }).where(eq(bookingMessages.key, key));
		} catch (error) {
			// Kept failed and shown on the bookings screen; not retried, so a broken address is not mailed again and again.
			const message = error instanceof Error ? error.message : String(error);
			console.error("Booking message failed", { bookingId: booking.id, kind, error: message });
			await db.update(bookingMessages).set({ status: "failed", error: message.slice(0, 300) }).where(eq(bookingMessages.key, key));
		}
	}
	return sent;
}
