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
	weeklyLimit: number;
	monthlyLimit: number;
	/** Meetings of this type one e-mail may have ahead; 0 has no limit. */
	clientLimit: number;
	/** Percentage of the free times left out of the page, so the agenda looks fuller. */
	/** Look busy: times shown as booked each day, from `bookedMin` to `bookedMax`, and whole days closed per week. */
	bookedMin: number;
	bookedMax: number;
	fullDays: number;
	/** How long before the meeting the person who booked can still move or cancel it by their link. */
	changeNoticeMinutes: number;
	/** 1: a booking waits for the owner to approve it. */
	requireApproval: number;
	/** 1: the person proves the e-mail with a code before booking. */
	verifyEmail: number;
	/** 1: the page offers a waitlist, told when a place opens. */
	waitlist: number;
	/** 1: only someone with a single-use link can see and book the type. */
	inviteOnly: number;
};

/** Whole days, both included, as YYYY-MM-DD. */
export type TimeOff = { from: string; to: string };
