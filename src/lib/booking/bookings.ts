/**
 * Bookings as records of their own. The calendar events stay the truth of what is busy; a booking keeps who
 * booked, what happened to it and the hash of the guest's secret link, never the link itself.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingMessages, bookings, calendarEvents } from "@/db/schema";
import { chunkIds } from "@/lib/calendar/chunks";
import { isMissingTableError } from "@/lib/database-errors";
import { newId } from "@/lib/ids";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { BOOKED_PREFIX } from "./home-utils";
import { getBookingRules } from "./rules";
import { getOptions } from "./options";
import { periodBounds } from "./rules-utils";
import { sendPushContent } from "@/lib/push/server";
import { hostsOfMeetings, isRotating, saveAssignedHost } from "./teams";
import { escapeLike, LIKE_ESCAPE } from "@/db/sql";
import type { Booking, BookingMessageItem, NewBooking } from "./bookings-types";
import type { BookingEventRecord } from "./types";

type Db = ReturnType<typeof getDb>;

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
/** A link can move a meeting only so many times, since each move sends mail to an address nobody verified. */
export const MAX_GUEST_CHANGES = 5;

async function hashToken(token: string) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function calendarIdsOf(booking: Booking): string[] {
	try {
		const ids = JSON.parse(booking.calendarIds) as unknown;
		return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
	} catch {
		return [];
	}
}

/** Records a booking just made. Null when it could not be recorded: the meeting stands either way. */
export async function recordBooking(env: CloudflareEnv, input: NewBooking): Promise<{ id: string; token: string } | null> {
	try {
		const id = newId("bkg");
		const token = newToken();
		await getDb(env).insert(bookings).values({
			id,
			userId: input.event.userId,
			eventId: input.event.id,
			eventName: input.event.name,
			guestName: input.guestName,
			guestEmail: input.guestEmail,
			guestEmails: JSON.stringify(input.guestEmails),
			phone: input.phone,
			details: input.details,
			location: input.event.location,
			startsAt: new Date(input.startsAt),
			endsAt: new Date(input.endsAt),
			timeZone: input.event.timeZone,
			calendarIds: JSON.stringify(input.calendarIds),
			tokenHash: await hashToken(token),
			locale: input.locale,
			status: input.awaitingPayment ? "awaiting_payment" : input.pending ? "pending" : "confirmed",
		});
		if (await isRotating(getDb(env), input.event)) await tellAssignedHost(env, id, input);
		return { id, token };
	} catch (error) {
		console.error("Booking was not recorded", { eventId: input.event.id, error });
		return null;
	}
}

/** The team member who got the meeting is told, since the booking itself stays with the type's owner. */
async function tellAssignedHost(env: CloudflareEnv, bookingId: string, input: NewBooking) {
	try {
		const hostId = await saveAssignedHost(getDb(env), bookingId, input.event.userId, input.calendarIds);
		if (hostId && hostId !== input.event.userId) await sendPushContent(env, [hostId], { title: input.event.name, body: input.guestName, tag: `booking:${bookingId}`, url: "/calendar" });
	} catch (error) {
		console.error("Assigned host was not recorded or told", { bookingId, error });
	}
}

export async function findByToken(db: Db, token: string): Promise<Booking | null> {
	if (!TOKEN.test(token)) return null;
	try {
		const [row] = await db.select().from(bookings).where(eq(bookings.tokenHash, await hashToken(token))).limit(1);
		return row ?? null;
	} catch (error) {
		if (isMissingTableError(error)) return null;
		throw error;
	}
}

export async function listBookings(db: Db, userId: string): Promise<Booking[]> {
	try {
		return await db.select().from(bookings).where(eq(bookings.userId, userId)).orderBy(desc(bookings.startsAt)).limit(1000);
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

/** The reminders and follow-ups already taken for these bookings, by booking id. */
export async function messagesOf(db: Db, ids: string[]): Promise<Map<string, BookingMessageItem[]>> {
	const map = new Map<string, BookingMessageItem[]>();
	try {
		for (const chunk of chunkIds(ids)) {
			for (const row of await db.select().from(bookingMessages).where(inArray(bookingMessages.bookingId, chunk))) {
				const [, kind, minutes] = row.key.split("|");
				if (kind === "d") continue;
				const list = map.get(row.bookingId) ?? [];
				list.push({ kind: kind === "payment" ? "payment" : kind === "sms" ? "sms" : kind === "f" ? "followUp" : "reminder", minutes: kind === "sms" ? 0 : Number(minutes) || 0, status: row.status, error: row.error, at: row.createdAt.toISOString() });
				map.set(row.bookingId, list);
			}
		}
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
	return map;
}

/** False when the host removed the meeting from the calendar by hand. */
export async function stillInCalendar(db: Db, booking: Booking): Promise<boolean> {
	const ids = calendarIdsOf(booking);
	if (!ids.length) return false;
	const rows = await db.select({ id: calendarEvents.id }).from(calendarEvents).where(inArray(calendarEvents.id, ids));
	return rows.length === ids.length;
}

export const guestCanChange = (booking: Booking, noticeMinutes: number, now = Date.now()) =>
	booking.status === "confirmed" && now < booking.startsAt.getTime() - noticeMinutes * 60_000;

const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll("+", "-").replaceAll("/", "_");

/** Confirms a booking waiting for approval and gives it a fresh secret link, returned once for the confirmation. */
export async function approveBooking(db: Db, userId: string, id: string): Promise<{ booking: Booking; token: string } | null> {
	const token = newToken();
	const rows = await db.update(bookings).set({ status: "confirmed", tokenHash: await hashToken(token), updatedAt: new Date() })
		.where(and(eq(bookings.id, id), eq(bookings.userId, userId), eq(bookings.status, "pending"), sql`${bookings.startsAt} > ${Math.floor(Date.now() / 1000)}`))
		.returning();
	return rows[0] ? { booking: rows[0], token } : null;
}

/** Turns a waiting booking down, or several whose time came without an answer; their times are freed. */
export async function declineBookings(db: Db, where: ReturnType<typeof and>, reason: string): Promise<Booking[]> {
	const rows = await db.update(bookings).set({ status: "canceled", cancelReason: reason.trim().slice(0, 500), updatedAt: new Date() })
		.where(and(eq(bookings.status, "pending"), where)).returning();
	const ids = rows.flatMap(calendarIdsOf);
	for (const chunk of chunkIds(ids)) await db.delete(calendarEvents).where(inArray(calendarEvents.id, chunk));
	return rows;
}

/** Cancels once: only a confirmed booking turns canceled, and only then are its times freed. */
export async function cancelBooking(db: Db, booking: Booking, reason: string): Promise<boolean> {
	const turned = await db.update(bookings).set({ status: "canceled", cancelReason: reason.trim().slice(0, 500), updatedAt: new Date() })
		.where(and(eq(bookings.id, booking.id), eq(bookings.status, "confirmed"))).returning({ id: bookings.id });
	if (!turned.length) return false;
	const ids = calendarIdsOf(booking);
	if (ids.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, ids));
	return true;
}

export async function markNoShow(db: Db, userId: string, id: string, absent: boolean): Promise<boolean> {
	const rows = await db.update(bookings).set({ status: absent ? "no_show" : "confirmed", updatedAt: new Date() })
		.where(and(eq(bookings.id, id), eq(bookings.userId, userId), eq(bookings.status, absent ? "confirmed" : "no_show"), sql`${bookings.startsAt} <= ${Math.floor(Date.now() / 1000)}`))
		.returning({ id: bookings.id });
	return rows.length === 1;
}

/**
 * Moves the meeting only when no host is busy at the new time and the type's limits hold, in the same statement
 * that moves it. The derived tables with a limit are what lets MySQL read the table it is updating.
 */
async function moveCalendarEvents(env: CloudflareEnv, event: BookingEventRecord, ids: string[], startsAt: string, endsAt: string): Promise<boolean> {
	const rules = await getBookingRules(getDb(env), event.id);
	const start = Math.floor(new Date(startsAt).getTime() / 1000);
	const end = Math.floor(new Date(endsAt).getTime() / 1000);
	const idList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
	const hostList = sql.join(event.hostIds.map((id) => sql`${id}`), sql`, `);
	const localDate = zonedDateFields(new Date(startsAt), event.timeZone).toISOString().slice(0, 10);
	const limits = ([["day", rules.dailyLimit], ["week", rules.weeklyLimit], ["month", rules.monthlyLimit]] as const)
		.filter(([, limit]) => limit > 0)
		.map(([period, limit]) => {
			const [from, to] = periodBounds(localDate, period).map((date) => Math.floor(dateFromZonedFields(new Date(`${date}T00:00:00Z`), event.timeZone).getTime() / 1000));
			return sql` and (select count(*) from (select taken.${sql.identifier("id")} from ${calendarEvents} taken where taken.${sql.identifier("user_id")} = ${event.hostIds[0]}
				and taken.${sql.identifier("id")} not in (${idList})
				and taken.${sql.identifier("description")} like ${`${BOOKED_PREFIX}%`}
				and taken.${sql.identifier("title")} like ${`${escapeLike(event.name)} com %`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}
				and taken.${sql.identifier("starts_at")} >= ${from} and taken.${sql.identifier("starts_at")} < ${to} limit 5000) counted) < ${limit}`;
		});
	const { seats } = await getOptions(getDb(env), event.id);
	const sameTime = (alias: string) => sql`${sql.raw(alias)}.${sql.identifier("description")} like ${`${BOOKED_PREFIX}%`}
		and ${sql.raw(alias)}.${sql.identifier("title")} like ${`${escapeLike(event.name)} com %`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}
		and ${sql.raw(alias)}.${sql.identifier("starts_at")} = ${start} and ${sql.raw(alias)}.${sql.identifier("ends_at")} = ${end}`;
	const group = seats > 1
		? { skip: sql` and not (${sameTime("busy")})`, room: sql` and (select count(*) from (select seat.${sql.identifier("id")} from ${calendarEvents} seat where seat.${sql.identifier("user_id")} = ${event.hostIds[0]} and seat.${sql.identifier("id")} not in (${idList}) and ${sameTime("seat")} limit 5000) seated) < ${seats}` }
		: { skip: sql``, room: sql`` };
	const result = await getDb(env).run(sql`update ${calendarEvents}
		set ${sql.identifier("starts_at")} = ${start}, ${sql.identifier("ends_at")} = ${end}, ${sql.identifier("updated_at")} = ${Math.floor(Date.now() / 1000)}
		where ${sql.identifier("id")} in (${idList})
		and (select count(*) from (select busy.${sql.identifier("id")} from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList})
			and busy.${sql.identifier("id")} not in (${idList}) and busy.${sql.identifier("repeat")} = 'none'
			and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} <> 'needs-action')
			and busy.${sql.identifier("starts_at")} < ${end + rules.bufferAfter * 60} and busy.${sql.identifier("ends_at")} > ${start - rules.bufferBefore * 60}${group.skip} limit 1) clash) = 0${group.room}${sql.join(limits, sql``)}`);
	return (result as unknown as { meta: { changes: number } }).meta.changes === ids.length;
}

/** The booking is claimed first, so a cancel and a move, or two moves, cannot cross. Returns the moved record. */
export async function rescheduleBooking(env: CloudflareEnv, event: BookingEventRecord, booking: Booking, startsAt: string, endsAt: string): Promise<Booking | null> {
	const db = getDb(env);
	const ids = calendarIdsOf(booking);
	if (!ids.length || booking.changes >= MAX_GUEST_CHANGES) return null;
	const claim = (from: number, to: number) => db.update(bookings).set({ changes: to, updatedAt: new Date() })
		.where(and(eq(bookings.id, booking.id), eq(bookings.status, "confirmed"), eq(bookings.changes, from))).returning({ id: bookings.id });
	if (!(await claim(booking.changes, booking.changes + 1)).length) return null;
	let moved = false;
	try {
		// Given out by rotation, only the host who holds it has to be free at the new time.
		const holding = (await isRotating(db, event)) ? { ...event, hostIds: await hostsOfMeetings(db, ids) } : event;
		moved = holding.hostIds.length > 0 && await moveCalendarEvents(env, holding, ids, startsAt, endsAt);
		if (moved) await db.update(bookings).set({ startsAt: new Date(startsAt), endsAt: new Date(endsAt), updatedAt: new Date() }).where(eq(bookings.id, booking.id));
	} finally {
		if (!moved) await claim(booking.changes + 1, booking.changes);
	}
	return moved ? { ...booking, startsAt: new Date(startsAt), endsAt: new Date(endsAt), changes: booking.changes + 1 } : null;
}
