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
	pending?: boolean;
	awaitingPayment?: boolean;
};

export type BookingView = "upcoming" | "pending" | "awaitingPayment" | "past" | "canceled" | "all";

/** An empty value filters nothing; `from` and `to` are YYYY-MM-DD. */
export type BookingFilters = { search: string; eventId: string; from: string; to: string };

/** What the bookings screen receives: no token hash, no calendar ids. */
export type BookingListItem = {
	payment?: { status: import("./payments/types").Payment["status"]; amount: number; currency: string; error: string };
	id: string;
	eventId: string;
	eventName: string;
	location: string;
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
	messages: BookingMessageItem[];
};

export type BookingMessageItem = { kind: "reminder" | "followUp" | "payment" | "sms"; minutes: number; status: "claimed" | "sent" | "failed"; error: string; at: string };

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
