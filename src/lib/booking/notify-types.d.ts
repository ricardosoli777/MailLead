/** The messages a booking type sends on its own: reminders before, a thank-you after. */
export type BookingNotify = {
	/** Minutes before the start, nearest last; empty sends none. */
	reminders: number[];
	/** Hours after the end; 0 sends no follow-up. */
	followUpHours: number;
	followUpSubject: string;
	followUpBody: string;
};
