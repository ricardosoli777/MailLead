/** Stored scheduling rules and days off. Before the migration everything reads as the default. */
import { inArray } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingRules, TimeOff } from "./rules-types";
import { DEFAULT_BOOKING_RULES, readRules, readTimeOff } from "./rules-utils";

type Db = ReturnType<typeof getDb>;

const eventKey = (eventId: string) => `event:${eventId}`;
const offKey = (userId: string) => `off:${userId}`;
export const intakeKey = (eventId: string) => `form:${eventId}`;
export const datesKey = (eventId: string) => `dates:${eventId}`;
export const scheduleLinkKey = (eventId: string) => `schedule:${eventId}`;
export const notifyKey = (eventId: string) => `notify:${eventId}`;
export const optionsKey = (eventId: string) => `options:${eventId}`;
export const embedKey = (userId: string) => `embed:${userId}`;

export async function readValues(db: Db, keys: string[]): Promise<Map<string, unknown>> {
	if (!keys.length) return new Map();
	try {
		const rows = await db.select({ key: bookingRules.key, value: bookingRules.value }).from(bookingRules).where(inArray(bookingRules.key, keys));
		return new Map(rows.map((row) => [row.key, JSON.parse(row.value) as unknown]));
	} catch (error) {
		if (isMissingTableError(error)) return new Map();
		throw error;
	}
}

export async function writeValue(db: Db, key: string, userId: string, value: unknown) {
	const values = { value: JSON.stringify(value), updatedAt: new Date() };
	await db.insert(bookingRules).values({ key, userId, ...values }).onConflictDoUpdate({ target: bookingRules.key, set: values });
}

export const getBookingRules = async (db: Db, eventId: string): Promise<BookingRules> => readRules((await readValues(db, [eventKey(eventId)])).get(eventKey(eventId)));

export async function withBookingRules<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { rules: BookingRules })[]> {
	const values = await readValues(db, events.map((event) => eventKey(event.id)));
	return events.map((event) => ({ ...event, rules: readRules(values.get(eventKey(event.id))) }));
}

export async function saveBookingRules(db: Db, eventId: string, userId: string, rules: BookingRules) {
	try {
		await writeValue(db, eventKey(eventId), userId, rules);
	} catch (error) {
		// Without the table the defaults apply anyway; only a changed rule would be lost.
		if (!isMissingTableError(error) || JSON.stringify(rules) !== JSON.stringify(DEFAULT_BOOKING_RULES)) throw error;
	}
}

export async function removeBookingRules(db: Db, eventId: string) {
	try {
		await db.delete(bookingRules).where(inArray(bookingRules.key, [eventKey(eventId), intakeKey(eventId), datesKey(eventId), scheduleLinkKey(eventId), notifyKey(eventId), optionsKey(eventId), `library-link:${eventId}`]));
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
}

/** The days off of any of these users. */
export async function getTimeOff(db: Db, userIds: string[]): Promise<TimeOff[]> {
	const values = await readValues(db, userIds.map(offKey));
	return [...values.values()].flatMap((value) => readTimeOff(value) ?? []);
}

export const saveTimeOff = (db: Db, userId: string, periods: TimeOff[]) => writeValue(db, offKey(userId), userId, periods);
