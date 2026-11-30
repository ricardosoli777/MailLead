/** Which tab each booking belongs to and what the filters let through. Pure, so the screen and the tests agree. */
import type { BookingFilters, BookingListItem, BookingView } from "./bookings-types";

export const BOOKING_VIEWS = ["upcoming", "pending", "awaitingPayment", "past", "canceled", "all"] as const;

export function viewOf(item: BookingListItem, now: number): Exclude<BookingView, "all"> {
	if (item.status === "canceled") return "canceled";
	if (item.status === "pending") return "pending";
	if (item.status === "awaiting_payment") return "awaitingPayment";
	return new Date(item.endsAt).getTime() >= now ? "upcoming" : "past";
}

/** `dayOf` gives the meeting's date (YYYY-MM-DD) as the person reading the screen sees it. */
export function filterBookings(items: BookingListItem[], filters: BookingFilters, dayOf: (iso: string) => string): BookingListItem[] {
	const needle = filters.search.trim().toLowerCase();
	return items.filter((item) => {
		if (filters.eventId && item.eventId !== filters.eventId) return false;
		if (needle && ![item.guestName, item.guestEmail, item.phone, item.eventName].some((value) => value.toLowerCase().includes(needle))) return false;
		if (!filters.from && !filters.to) return true;
		const day = dayOf(item.startsAt);
		return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to);
	});
}

/** `items` arrive newest meeting first; what is still ahead reads soonest first. */
export function bookingsInView(items: BookingListItem[], view: BookingView, now: number): BookingListItem[] {
	const shown = view === "all" ? [...items] : items.filter((item) => viewOf(item, now) === view);
	return view === "upcoming" || view === "pending" || view === "awaitingPayment" ? shown.reverse() : shown;
}

/** One entry per booked type, named as in its most recent booking. */
export function bookedTypes(items: BookingListItem[]): { id: string; name: string }[] {
	const names = new Map<string, string>();
	for (const item of [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) if (!names.has(item.eventId)) names.set(item.eventId, item.eventName);
	return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
