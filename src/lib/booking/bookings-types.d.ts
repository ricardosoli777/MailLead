export type Booking = typeof import("@/db/schema").bookings.$inferSelect;

export type NewBooking = {
	event: import("./types").BookingEventRecord;
	guestName: string;
	guestEmail: string;
	guestEmails: string[];
	phone: string;
	details: string;
	startsAt: string;
	endsAt: string;
	calendarIds: string[];
	locale: string;
};

/** What the bookings screen receives: no token hash, no calendar ids. */
export type BookingListItem = {
	id: string;
	eventName: string;
	guestName: string;
	guestEmail: string;
	guestEmails: string[];
	phone: string;
	details: string;
	startsAt: string;
	endsAt: string;
	status: Booking["status"];
	cancelReason: string;
	createdAt: string;
};

/** What the person holding the secret link sees. */
export type ManagedBooking = {
	eventName: string;
	hostName: string;
	guestName: string;
	location: string;
	startsAt: string;
	endsAt: string;
	status: Booking["status"];
	color: string;
};
