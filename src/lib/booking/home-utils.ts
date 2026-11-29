import type { HomeEvent } from "./home-types";

/** How createBookedCalendarEvents starts the description; bookings are not their own table yet. */
export const BOOKED_PREFIX = "Agendado por ";

export function summarizeBookings(rows: HomeEvent[], now: Date) {
	const week = now.getTime() + 7 * 86_400_000;
	const month = now.getTime() - 30 * 86_400_000;
	const booked = rows.filter((row) => row.description.startsWith(BOOKED_PREFIX));
	const ahead = booked.filter((row) => row.startsAt.getTime() >= now.getTime()).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
	return {
		next7Days: ahead.filter((row) => row.startsAt.getTime() < week).length,
		received30Days: booked.filter((row) => row.createdAt.getTime() >= month).length,
		upcoming: ahead.slice(0, 5).map((row) => ({ id: row.id, title: row.title, startsAt: row.startsAt.toISOString() })),
	};
}
