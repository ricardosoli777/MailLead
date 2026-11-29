/** Provider IDs stay server-side. A durable creation claim avoids duplicate remote meetings on retry. */
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookingRules, bookings, calendarEvents } from "@/db/schema";
import { sendPushContent } from "@/lib/push/server";
import { calendarIdsOf } from "./bookings";
import { getOptions } from "./options";
import { hasProviderConnection, providerApi } from "./provider-oauth";
import { readValues } from "./rules";
import type { Booking } from "./bookings-types";
import type { BookingProvider } from "./provider-types";
import type { ExternalNet } from "./external-types";
import { ExternalCalendarError } from "./external-utils";

type Remote = { id?: string; link?: string; pending?: boolean };
const eventTimes = (booking: Booking) => ({ start: { dateTime: booking.startsAt.toISOString(), timeZone: "UTC" }, end: { dateTime: booking.endsAt.toISOString(), timeZone: "UTC" } });
const zoomTimes = (booking: Booking) => ({ start_time: booking.startsAt.toISOString(), duration: Math.ceil((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000), timezone: booking.timeZone });
const validLink = (value: unknown, provider: BookingProvider): value is string => {
	try { const url = new URL(String(value)); return url.protocol === "https:" && !url.username && !url.password && (provider === "zoom" ? /(^|\.)zoom\.us$/.test(url.hostname) : ["teams.microsoft.com", "teams.live.com"].includes(url.hostname)); } catch { return false; }
};

async function saveLocation(env: CloudflareEnv, booking: Booking, link: string) {
	await getDb(env).update(bookings).set({ location: link }).where(eq(bookings.id, booking.id));
	const ids = calendarIdsOf(booking);
	if (ids.length) await getDb(env).update(calendarEvents).set({ location: link, updatedAt: new Date() }).where(inArray(calendarEvents.id, ids));
}

export async function syncBookingProvider(env: CloudflareEnv, provider: BookingProvider, booking: Booking, action: "create" | "move" | "remove", net: ExternalNet = {}): Promise<string | null> {
	const db = getDb(env);
	const key = `remote:${provider}:${booking.id}`;
	try {
		if (!await hasProviderConnection(env, provider, booking.userId)) return null;
		const remote = (await readValues(db, [key])).get(key) as Remote | undefined;
		if (remote?.pending) throw new Error("Remote creation has an unknown outcome; check the provider before retrying");
		const options = await getOptions(db, booking.eventId);
		const [type] = await db.select({ location: bookingEvents.location }).from(bookingEvents).where(eq(bookingEvents.id, booking.eventId)).limit(1);
		const video = options.video === (provider === "microsoft" ? "teams" : "zoom") && options.seats === 1 && (!booking.location || !type || booking.location === type.location || booking.location === remote?.link);
		if (provider === "zoom" && !remote && !video) return null;
		if (action === "create" && remote?.id) {
			if (remote.link) await saveLocation(env, booking, remote.link);
			return remote.link ?? null;
		}
		if (action !== "create" && !remote?.id) return null;
		const path = provider === "microsoft" ? `/me/events/${encodeURIComponent(remote?.id ?? "")}` : `/meetings/${encodeURIComponent(remote?.id ?? "")}`;
		if (action === "remove") {
			const response = await providerApi(env, provider, booking.userId, path, { method: "DELETE" }, net);
			if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error("Remote deletion failed");
			await db.delete(bookingRules).where(eq(bookingRules.key, key));
			return null;
		}
		if (action === "move") {
			const response = await providerApi(env, provider, booking.userId, path, { method: "PATCH", body: provider === "microsoft" ? eventTimes(booking) : zoomTimes(booking) }, net);
			if (!response.ok) throw new Error("Remote reschedule failed");
			return remote?.link ?? null;
		}
		const claim = JSON.stringify({ pending: true });
		const claimed = await db.insert(bookingRules).values({ key, userId: booking.userId, value: claim, updatedAt: new Date() }).onConflictDoNothing().returning({ key: bookingRules.key });
		if (!claimed.length) throw new Error("Remote creation already claimed");
		const body = provider === "microsoft"
			? { subject: `${booking.eventName} com ${booking.guestName}`, body: { contentType: "text", content: `${booking.guestName} <${booking.guestEmail}>\n${booking.details ?? ""}` }, ...eventTimes(booking), transactionId: booking.id, ...(video ? { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" } : { location: { displayName: booking.location } }) }
			: { topic: booking.eventName, type: 2, ...zoomTimes(booking), default_password: true, settings: { waiting_room: true, join_before_host: false, use_pmi: false, approval_type: 2 } };
		const response = await providerApi(env, provider, booking.userId, provider === "microsoft" ? "/me/events" : "/users/me/meetings", { method: "POST", body }, net);
		if (!response.ok) {
			// Only a definite rejection is safe to retry. A timeout/5xx may follow an accepted creation.
			if (response.status >= 400 && response.status < 500 && response.status !== 408) await db.delete(bookingRules).where(and(eq(bookingRules.key, key), eq(bookingRules.value, claim)));
			throw new Error("Remote creation failed");
		}
		const data = await response.json() as { id?: string | number; join_url?: string; onlineMeeting?: { joinUrl?: string } };
		if (!data.id) throw new Error("Remote creation returned no identifier");
		const link = video ? (provider === "microsoft" ? data.onlineMeeting?.joinUrl : data.join_url) : undefined;
		await db.update(bookingRules).set({ value: JSON.stringify({ id: String(data.id), ...(validLink(link, provider) ? { link } : {}) }), updatedAt: new Date() }).where(eq(bookingRules.key, key));
		if (video && !validLink(link, provider)) throw new Error("Video link is not ready; check the provider");
		if (link && validLink(link, provider)) { await saveLocation(env, booking, link); return link; }
		return null;
	} catch (failure) {
		if (failure instanceof ExternalCalendarError && ["reconnect", "permission", "provider_app", "unreadable_key"].includes(failure.code)) await db.delete(bookingRules).where(and(eq(bookingRules.key, key), eq(bookingRules.value, JSON.stringify({ pending: true }))));
		// Do not log provider bodies, credentials or meeting start URLs.
		console.error("Booking provider sync failed", { provider, bookingId: booking.id, action, error: failure instanceof Error ? failure.message : "unknown" });
		await sendPushContent(env, [booking.userId], { title: provider === "microsoft" ? "Outlook/Teams: confira a reserva" : "Zoom: confira a reserva", body: "A sincronização não foi concluída. Confira também no provedor antes de tentar novamente.", tag: `${provider}:${booking.id}`, url: "/calendar/bookings" }).catch(() => undefined);
		return null;
	}
}
