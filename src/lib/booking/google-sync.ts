/**
 * Writes a booking into the owner's Google Calendar, moves it and removes it (R10.3), with a Meet link when the
 * type asks for one (R11.1). Never throws: the booking stands, and the owner is told when Google could not be reached.
 */
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookings, calendarEvents } from "@/db/schema";
import { sendPushContent } from "@/lib/push/server";
import { calendarIdsOf } from "./bookings";
import { googleRefreshToken, refreshGoogleCalendar } from "./external";
import type { ExternalNet } from "./external-types";
import { googleApi, googleEventId } from "./google";
import { googleBookingDestination } from "./google-calendars";
import { getOptions } from "./options";
import type { Booking } from "./bookings-types";

type GoogleEvent = { hangoutLink?: string };

const times = (booking: Booking) => ({
	start: { dateTime: booking.startsAt.toISOString(), timeZone: booking.timeZone },
	end: { dateTime: booking.endsAt.toISOString(), timeZone: booking.timeZone },
});

/** A Meet link belongs to one guest: not for group times, nor when the guest chose another place. */
async function wantsMeet(env: CloudflareEnv, booking: Booking): Promise<boolean> {
	const options = await getOptions(getDb(env), booking.eventId);
	if (!options.meet || options.seats > 1) return false;
	const [type] = await getDb(env).select({ location: bookingEvents.location }).from(bookingEvents).where(eq(bookingEvents.id, booking.eventId)).limit(1);
	return !type || !booking.location || booking.location === type.location;
}

async function insert(env: CloudflareEnv, token: string, booking: Booking, net: ExternalNet): Promise<string | null> {
	const id = await googleEventId(booking.id);
	const destination = encodeURIComponent(await googleBookingDestination(env, booking.userId, booking.id, true));
	const meet = await wantsMeet(env, booking);
	const response = await googleApi(env, token, `/calendars/${destination}/events?conferenceDataVersion=1&sendUpdates=none`, {
		method: "POST",
		body: {
			id,
			summary: `${booking.eventName} com ${booking.guestName}`,
			// The guest is not added as an attendee: the app sends its own invite.
			description: [`${booking.guestName} <${booking.guestEmail}>`, booking.details].filter(Boolean).join("\n\n"),
			location: meet ? "" : booking.location,
			...times(booking),
			...(meet ? { conferenceData: { createRequest: { requestId: id, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
		},
	}, net);
	if (!response.ok && response.status !== 409) throw new Error(`Google answered ${response.status}`);
	if (!meet) return null;
	let link = response.ok ? ((await response.json().catch(() => null)) as GoogleEvent | null)?.hangoutLink : undefined;
	// Google may still be creating the room when it answers.
	if (!link) link = ((await (await googleApi(env, token, `/calendars/${destination}/events/${id}`, { method: "GET" }, net)).json().catch(() => null)) as GoogleEvent | null)?.hangoutLink;
	if (!link?.startsWith("https://meet.google.com/")) throw new Error("Google did not create the Meet link");
	return link;
}

/**
 * Returns the Meet link when one was created, after saving it as the booking's place so the confirmation, the
 * reminders and the calendar all show it.
 */
export async function syncBookingToGoogle(env: CloudflareEnv, booking: Booking, action: "create" | "move" | "remove", net: ExternalNet = {}): Promise<string | null> {
	try {
		const token = await googleRefreshToken(env, booking.userId);
		if (!token) return null;
		let link: string | null = null;
		const id = await googleEventId(booking.id);
		const destination = encodeURIComponent(await googleBookingDestination(env,booking.userId,booking.id,action === "create"));
		if (action === "create") {
			link = await insert(env, token, booking, net);
			if (link) {
				await getDb(env).update(bookings).set({ location: link }).where(eq(bookings.id, booking.id));
				const ids = calendarIdsOf(booking);
				if (ids.length) await getDb(env).update(calendarEvents).set({ location: link, updatedAt: new Date() }).where(inArray(calendarEvents.id, ids));
			}
		} else if (action === "move") {
			const response = await googleApi(env, token, `/calendars/${destination}/events/${id}?sendUpdates=none`, { method: "PATCH", body: times(booking) }, net);
			if (response.status === 404) await insert(env, token, booking, net);
			else if (!response.ok) throw new Error(`Google answered ${response.status}`);
		} else {
			const response = await googleApi(env, token, `/calendars/${destination}/events/${id}?sendUpdates=none`, { method: "DELETE" }, net);
			if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error(`Google answered ${response.status}`);
		}
		// So a time freed or taken there counts at once.
		await refreshGoogleCalendar(env, booking.userId, net);
		return link;
	} catch (error) {
		console.error("Google Calendar was not updated", { bookingId: booking.id, action, error: error instanceof Error ? error.message : String(error) });
		await sendPushContent(env, [booking.userId], { title: "Google Agenda não atualizada", body: `Confira a reserva de ${booking.guestName} em ${booking.eventName}.`, tag: `google:${booking.id}`, url: "/calendar/bookings" }).catch(() => undefined);
		return null;
	}
}

/** For a booking only known by its id, such as one just recorded. */
export async function syncNewBooking(env: CloudflareEnv, bookingId: string, net: ExternalNet = {}): Promise<string | null> {
	const [booking] = await getDb(env).select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
	return booking ? syncBookingToGoogle(env, booking, "create", net) : null;
}
