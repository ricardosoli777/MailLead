/** Reading bookings and free times for the API and for assistants. Everything is scoped to one owner. */
import { and, desc, eq, gte, lt, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookings } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { availableBookingSlots } from "./availability";
import { parseBookingHostIds } from "./hosts";
import { publicBooking } from "./public-record";
import { parseBookingTimeRanges, parseBookingWeekdays } from "./utils";
import type { BookingEventRecord } from "./types";
import type { BookingQuery } from "./query-types";

export const BOOKING_STATUSES = ["confirmed", "pending", "awaiting_payment", "canceled", "no_show"] as const;

export async function queryBookings(env: CloudflareEnv, userId: string, query: BookingQuery) {
	const conditions: SQL[] = [eq(bookings.userId, userId)];
	if (query.status) conditions.push(eq(bookings.status, query.status));
	if (query.from) conditions.push(gte(bookings.startsAt, query.from));
	if (query.to) conditions.push(lt(bookings.startsAt, query.to));
	try {
		const rows = await getDb(env).select().from(bookings).where(and(...conditions)).orderBy(desc(bookings.startsAt)).limit(query.limit);
		return rows.map(publicBooking);
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

export async function ownedBooking(env: CloudflareEnv, userId: string, id: string) {
	const [row] = await getDb(env).select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.userId, userId))).limit(1);
	return row ?? null;
}

export async function queryBookingTypes(env: CloudflareEnv, userId: string) {
	return getDb(env).select({ id: bookingEvents.id, slug: bookingEvents.slug, name: bookingEvents.name, durationMinutes: bookingEvents.durationMinutes, location: bookingEvents.location, timeZone: bookingEvents.timeZone, enabled: bookingEvents.enabled })
		.from(bookingEvents).where(eq(bookingEvents.userId, userId)).orderBy(bookingEvents.createdAt);
}

/** The times a guest would be offered. Null when the type is not this owner's or is switched off. */
export async function queryFreeSlots(env: CloudflareEnv, userId: string, typeId: string, days: number) {
	const [row] = await getDb(env).select().from(bookingEvents).where(and(eq(bookingEvents.id, typeId), eq(bookingEvents.userId, userId), eq(bookingEvents.enabled, true))).limit(1);
	if (!row) return null;
	const event = { ...row, hostIds: parseBookingHostIds(row.hostIds, row.userId), weekdays: parseBookingWeekdays(row.weekdays), timeRanges: parseBookingTimeRanges(row.timeRanges, { startTime: row.startTime, endTime: row.endTime }) } as BookingEventRecord;
	const slots = await availableBookingSlots(env, event, days);
	return slots.map(({ startsAt, endsAt, seatsLeft }) => ({ startsAt, endsAt, ...(seatsLeft === undefined ? {} : { seatsLeft }) }));
}
