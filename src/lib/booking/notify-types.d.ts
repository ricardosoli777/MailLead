/** Emails sent by a booking type, kept separately from Marketing campaigns. */
export type BookingNoticeTemplate = { subject: string; body: string };
export type BookingNoticeKind = "canceled" | "rescheduled" | "declined" | "pending";
export type BookingNotify = {
	/** Minutes before the start, nearest last; empty sends none. */
	reminders: number[];
	reminderSubject: string;
	reminderBody: string;
	/** Hours after the end; 0 sends no follow-up. */
	followUpHours: number;
	followUpSubject: string;
	followUpBody: string;
	/** Guest-facing copies for reservation changes; host notices stay system-generated. */
	notices: Record<BookingNoticeKind, BookingNoticeTemplate>;
};
