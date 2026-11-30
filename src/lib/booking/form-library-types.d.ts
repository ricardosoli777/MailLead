import type { BookingIntake } from "./intake-types";
import type { BookingPrice } from "./payments/types";

export type CalendarForm = {
	id: string;
	name: string;
	intake: BookingIntake;
	payment: BookingPrice | null;
	confirmationSubject: string;
	confirmationBody: string;
	thankYouUrl: string;
	listId: string;
	tags: string;
	consentText: string;
	doubleOptIn: boolean;
	campaignId: string;
};
