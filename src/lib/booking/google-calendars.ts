import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { googleApi } from "./google";
import { googleRefreshToken, refreshGoogleCalendar, requireGoogleCalendarReview } from "./external";
import { listGoogleCalendarsWithToken } from "./google-calendar-list";
import { ExternalCalendarError } from "./external-utils";
import { readValues, writeValue } from "./rules";
import { googleCalendarSettings, googleCalendarSettingsKey } from "./google-calendar-settings";
import type { GoogleCalendar, GoogleCalendarSettings } from "./google-calendars-types";
import type { ExternalNet } from "./external-types";

export async function listGoogleCalendars(env: CloudflareEnv, userId: string, net: ExternalNet = {}): Promise<GoogleCalendar[]> {
	const token = await googleRefreshToken(env, userId); if (!token) throw new ExternalCalendarError("reconnect");
	return listGoogleCalendarsWithToken(env, token, net);
}

export async function saveGoogleCalendarSettings(env: CloudflareEnv, userId: string, input: unknown, net: ExternalNet = {}) {
	if (!input || typeof input !== "object") return false;
	const value = input as GoogleCalendarSettings;
	if (!Array.isArray(value.hidden) || !Array.isArray(value.blocking) || value.hidden.length > 1000 || value.blocking.length > 25 || typeof value.destination !== "string") return false;
	const calendars = await listGoogleCalendars(env, userId, net), ids = new Set(calendars.map(item => item.id));
	if (![...value.hidden, ...value.blocking, value.destination].every(id => typeof id === "string" && ids.has(id))) return false;
	// Invalidate earlier reads before changing choices, even when timestamps share a millisecond.
	await requireGoogleCalendarReview(env, userId);
	await writeValue(getDb(env), googleCalendarSettingsKey(userId), userId, { hidden: [...new Set(value.hidden)], blocking: [...new Set(value.blocking)], destination: value.destination, changedAt: Date.now(), revision: crypto.randomUUID() });
	// Old busy intervals must not survive a deliberate change to which calendars block reservations.
	await refreshGoogleCalendar(env, userId, net);
	return true;
}

/** Request ID prevents double-click/retry from creating another calendar. Unknown outcomes require manual checking. */
export async function createGoogleCalendar(env: CloudflareEnv, userId: string, name: unknown, requestId: unknown, zone: string, net: ExternalNet = {}): Promise<GoogleCalendar> {
	if (typeof name !== "string" || !name.trim() || name.trim().length > 200 || typeof requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(requestId)) throw new ExternalCalendarError("bad_url");
	const token = await googleRefreshToken(env, userId); if (!token) throw new ExternalCalendarError("reconnect");
	const db = getDb(env), key = `google-create:${userId}:${requestId}`;
	const claim = await db.insert(bookingRules).values({ key, userId, value: JSON.stringify({state:"pending"}) }).onConflictDoNothing().returning();
	if (!claim.length) {
		const saved = (await readValues(db, [key])).get(key) as { calendar?: GoogleCalendar } | undefined;
		if (saved?.calendar) return saved.calendar;
		throw new ExternalCalendarError("expired");
	}
	const response = await googleApi(env, token, "/calendars", { method: "POST", body: { summary: name.trim(), timeZone: zone } }, net);
	if (response.status >= 400 && response.status < 500) {
		await db.delete(bookingRules).where(eq(bookingRules.key, key));
		throw new ExternalCalendarError(response.status === 403 ? "permission" : "unreachable");
	}
	const data = await response.json().catch(() => null) as { id?: string; summary?: string } | null;
	if (!response.ok || typeof data?.id !== "string") throw new ExternalCalendarError("expired");
	const calendar: GoogleCalendar = { id: data.id, name: name.trim(), primary: false, color: "#7c3aed", zone };
	await writeValue(db, key, userId, {state:"done", calendar});
	return calendar;
}

/** Keep the original destination for existing reservations, even after the user's default changes. */
export async function googleBookingDestination(env: CloudflareEnv, userId: string, bookingId: string, creating: boolean) {
	const db = getDb(env), key = `google-destination:${userId}:${bookingId}`;
	const old = (await readValues(db, [key])).get(key) as { id?: string } | undefined;
	if (old?.id) return old.id;
	const destination = creating ? (await googleCalendarSettings(env, userId)).destination : "primary";
	await db.insert(bookingRules).values({key, userId, value:JSON.stringify({id:destination})}).onConflictDoNothing();
	return ((await readValues(db,[key])).get(key) as {id:string}).id;
}
