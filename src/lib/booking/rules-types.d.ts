export type BookingRules = {
	/** How long before a time it can still be booked. */
	noticeMinutes: number;
	/** How far ahead the page offers times. */
	windowDays: number;
	/** Minutes between one offered start and the next. */
	stepMinutes: number;
	bufferBefore: number;
	bufferAfter: number;
	/** Bookings of this type per day; 0 has no limit. */
	dailyLimit: number;
};

/** Whole days, both included, as YYYY-MM-DD. */
export type TimeOff = { from: string; to: string };
