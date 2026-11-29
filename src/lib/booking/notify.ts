/** Kept next to the scheduling rules, so the settings need no migration of their own. */
import type { getDb } from "@/db";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingNotify } from "./notify-types";
import { DEFAULT_NOTIFY, readNotify } from "./notify-utils";
import { notifyKey, readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

export async function getNotifyMap(db: Db, eventIds: string[]): Promise<Map<string, BookingNotify>> {
	const values = await readValues(db, eventIds.map(notifyKey));
	return new Map(eventIds.map((id) => [id, readNotify(values.get(notifyKey(id)))]));
}

export async function withNotify<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { notify: BookingNotify })[]> {
	const map = await getNotifyMap(db, events.map((event) => event.id));
	return events.map((event) => ({ ...event, notify: map.get(event.id) ?? DEFAULT_NOTIFY }));
}

export async function saveNotify(db: Db, eventId: string, userId: string, notify: BookingNotify) {
	try {
		await writeValue(db, notifyKey(eventId), userId, notify);
	} catch (error) {
		if (!isMissingTableError(error) || JSON.stringify(notify) !== JSON.stringify(DEFAULT_NOTIFY)) throw error;
	}
}
