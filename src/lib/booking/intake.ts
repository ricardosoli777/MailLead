import { eventCalendarForm } from "./form-library";
/** Stored next to the scheduling rules, so the questions need no migration of their own. */
import type { getDb } from "@/db";
import { isMissingTableError } from "@/lib/database-errors";
import type { BookingIntake } from "./intake-types";
import { DEFAULT_INTAKE, readIntake } from "./intake-utils";
import { intakeKey, readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

export const getIntake = async (db: Db, eventId: string): Promise<BookingIntake> => (await eventCalendarForm(db, eventId))?.intake ?? readIntake((await readValues(db, [intakeKey(eventId)])).get(intakeKey(eventId)));

export async function withIntake<T extends { id: string }>(db: Db, events: T[]): Promise<(T & { intake: BookingIntake })[]> {
	const values = await readValues(db, events.map((event) => intakeKey(event.id)));
	return Promise.all(events.map(async (event) => ({ ...event, intake: (await eventCalendarForm(db, event.id))?.intake ?? readIntake(values.get(intakeKey(event.id))) })));
}

export async function saveIntake(db: Db, eventId: string, userId: string, intake: BookingIntake) {
	try {
		await writeValue(db, intakeKey(eventId), userId, intake);
	} catch (error) {
		// Without the table a form with no questions is what applies anyway.
		if (!isMissingTableError(error) || JSON.stringify(intake) !== JSON.stringify(DEFAULT_INTAKE)) throw error;
	}
}
