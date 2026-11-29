/** Kept next to the scheduling rules, so the choices need no migration of their own. */
import type { getDb } from "@/db";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingOptions } from "./options-types";
import { DEFAULT_OPTIONS, readOptions } from "./options-utils";
import { optionsKey, readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

export const getOptions = async (db: Db, eventId: string): Promise<BookingOptions> => readOptions((await readValues(db, [optionsKey(eventId)])).get(optionsKey(eventId)));

export async function withOptions<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { options: BookingOptions })[]> {
	const values = await readValues(db, events.map((event) => optionsKey(event.id)));
	return events.map((event) => ({ ...event, options: readOptions(values.get(optionsKey(event.id))) }));
}

export async function saveOptions(db: Db, eventId: string, userId: string, options: BookingOptions) {
	try {
		await writeValue(db, optionsKey(eventId), userId, options);
	} catch (error) {
		if (!isMissingTableError(error) || JSON.stringify(options) !== JSON.stringify(DEFAULT_OPTIONS)) throw error;
	}
}
