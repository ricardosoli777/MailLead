/**
 * Rotation: a type with several hosts gives each booking to one of them who is free, instead of requiring all.
 * Who got a booking is kept in booking_rules; without that row the booking belongs to its owner, as before.
 */
import { and, count, eq, gt, inArray, like, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents, users } from "@/db/schema";
import { escapeLike, LIKE_ESCAPE } from "@/db/sql";
import { BOOKED_PREFIX } from "./home-utils";
import { getOptions } from "./options";
import { readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

const assignedKey = (bookingId: string) => `host:${bookingId}`;

export async function isRotating(db: Db, event: { id: string; hostIds: string[] }): Promise<boolean> {
	return (event.hostIds?.length ?? 0) > 1 && !!(await getOptions(db, event.id)).rotate;
}

/** The hosts whose calendars hold these meetings. */
export async function hostsOfMeetings(db: Db, calendarIds: string[]): Promise<string[]> {
	if (!calendarIds.length) return [];
	const rows = await db.select({ userId: calendarEvents.userId }).from(calendarEvents).where(inArray(calendarEvents.id, calendarIds));
	return [...new Set(rows.map((row) => row.userId))];
}

/** Fewest meetings of this type still ahead first; ties keep the order of the type's host list. */
export async function byLoad(db: Db, event: { name: string }, hostIds: string[], now = new Date()): Promise<string[]> {
	const loads = await Promise.all(hostIds.map(async (hostId) => {
		const [row] = await db.select({ total: count() }).from(calendarEvents).where(and(
			eq(calendarEvents.userId, hostId),
			gt(calendarEvents.startsAt, now),
			like(calendarEvents.description, `${BOOKED_PREFIX}%`),
			sql`${calendarEvents.title} like ${`${escapeLike(event.name)} com %`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}`,
		));
		return { hostId, total: Number(row?.total ?? 0) };
	}));
	return loads.sort((a, b) => a.total - b.total).map((load) => load.hostId);
}

export async function saveAssignedHost(db: Db, bookingId: string, ownerId: string, calendarIds: string[]): Promise<string | null> {
	const [hostId] = await hostsOfMeetings(db, calendarIds);
	if (!hostId) return null;
	await writeValue(db, assignedKey(bookingId), ownerId, hostId);
	return hostId;
}

/** Null for a booking that was not given out by rotation. */
export async function assignedHost(db: Db, bookingId: string): Promise<{ id: string; name: string } | null> {
	const hostId = (await readValues(db, [assignedKey(bookingId)])).get(assignedKey(bookingId));
	if (typeof hostId !== "string") return null;
	const [user] = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, hostId)).limit(1);
	return user ?? null;
}
