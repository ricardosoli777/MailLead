/** Specific dates and saved schedules, stored next to the scheduling rules (no migration of their own). */
import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingEvents, bookingRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import type { SavedSchedule, SpecificDate } from "./hours-types";
import { readDates, readSchedules } from "./hours-utils";
import { datesKey, readValues, scheduleLinkKey, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

const schedulesKey = (userId: string) => `schedules:${userId}`;

export const getDates = async (db: Db, eventId: string): Promise<SpecificDate[]> => readDates((await readValues(db, [datesKey(eventId)])).get(datesKey(eventId))) ?? [];

export async function withHours<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { dates: SpecificDate[]; scheduleId: string })[]> {
	const values = await readValues(db, events.flatMap((event) => [datesKey(event.id), scheduleLinkKey(event.id)]));
	return events.map((event) => {
		const link = values.get(scheduleLinkKey(event.id));
		return { ...event, dates: readDates(values.get(datesKey(event.id))) ?? [], scheduleId: typeof link === "string" ? link : "" };
	});
}

/** Saves what the editor sent; `undefined` leaves that part as it was. */
export async function saveHours(db: Db, eventId: string, userId: string, input: { dates?: unknown; scheduleId?: unknown }) {
	try {
		const dates = input.dates === undefined ? null : readDates(input.dates);
		if (dates) await writeValue(db, datesKey(eventId), userId, dates);
		if (typeof input.scheduleId === "string") await writeValue(db, scheduleLinkKey(eventId), userId, input.scheduleId.slice(0, 80));
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
}

export const getSchedules = async (db: Db, userId: string): Promise<SavedSchedule[]> => readSchedules((await readValues(db, [schedulesKey(userId)])).get(schedulesKey(userId)));

export const saveSchedules = (db: Db, userId: string, schedules: SavedSchedule[]) => writeValue(db, schedulesKey(userId), userId, schedules);

/** Copies a changed schedule into this user's booking types that use it. Returns how many. */
export async function applySchedule(db: Db, userId: string, schedule: SavedSchedule): Promise<number> {
	const links = await db.select({ key: bookingRules.key, value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.userId, userId));
	const ids = links.filter((row) => row.key.startsWith("schedule:") && JSON.parse(row.value) === schedule.id).map((row) => row.key.slice("schedule:".length));
	let changed = 0;
	for (let index = 0; index < ids.length; index += 50) {
		const rows = await db.update(bookingEvents)
			.set({ weekdays: JSON.stringify(schedule.weekdays), timeRanges: JSON.stringify(schedule.timeRanges), startTime: schedule.timeRanges[0].startTime, endTime: schedule.timeRanges[0].endTime, updatedAt: new Date() })
			.where(and(eq(bookingEvents.userId, userId), inArray(bookingEvents.id, ids.slice(index, index + 50))))
			.returning({ id: bookingEvents.id });
		changed += rows.length;
	}
	return changed;
}
