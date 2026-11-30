export type PublicBookingEvent = {
	id: string;
	slug: string;
	userId: string;
	name: string;
	description: string;
	color?: string;
	durationMinutes: number;
	location: string;
	weekdays: number[] | string;
	startTime?: string;
	endTime?: string;
	timeZone: string;
};

export type BookingSlot = { startsAt: string; endsAt: string; localDate: string; time: string; seatsLeft?: number };

/** The steps and choices the type asks of the visitor. */
export type PageOptions = { verifyEmail: boolean; waitlist: boolean; approval: boolean; durations: number[]; durationMinutes: number; locations: string[]; guests: boolean; sms?: boolean; payment?: import("@/lib/booking/payments/types").BookingPrice };
