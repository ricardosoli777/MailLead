import type { BookingIntake } from "@/lib/booking/intake-types";
import type { BookingRules } from "@/lib/booking/rules-types";
import type { BookingNotify } from "@/lib/booking/notify-types";
import type { BookingOptions } from "@/lib/booking/options-types";
import type { SpecificDate } from "@/lib/booking/hours-types";
import type { BookingTimeRange } from "@/lib/booking/types";

export type BookingEvent = {
	calendarFormId?: string;
	id: string;
	userId: string;
	name: string;
	slug: string;
	description: string;
	color: string;
	hostIds: string;
	durationMinutes: number;
	location: string;
	weekdays: string;
	startTime: string;
	endTime: string;
	timeRanges: string;
	timeZone: string;
	enabled: boolean;
	/** The event's own guest confirmation; empty uses the built-in text. */
	confirmationSubject?: string;
	confirmationBody?: string;
	/** Marketing fields, only sent to the primary administrator. */
	marketingListId?: string;
	marketingTags?: string;
	marketingConsent?: string;
	marketingDoubleOptIn?: boolean;
	rules?: BookingRules;
	intake?: BookingIntake;
	notify?: BookingNotify;
	options?: BookingOptions;
	dates?: SpecificDate[];
	scheduleId?: string;
	isTemplate?: true;
};

export type BookingForm = {
	calendarFormId?: string;
	name: string;
	slug: string;
	description: string;
	color: string;
	hostIds: string[];
	durationMinutes: number;
	location: string;
	weekdays: number[];
	startTime: string;
	endTime: string;
	timeRanges: BookingTimeRange[];
	timeZone: string;
	enabled: boolean;
	confirmationSubject: string;
	confirmationBody: string;
	marketingListId: string;
	marketingNewList: string;
	marketingTags: string;
	marketingConsent: string;
	marketingDoubleOptIn: boolean;
	rules: BookingRules;
	intake: BookingIntake;
	notify: BookingNotify;
	options: BookingOptions;
	dates: SpecificDate[];
	/** The saved schedule these hours came from; empty for hours of its own. */
	scheduleId: string;
};

export type BookingHost = { id: string; name: string; email: string; hasAvatar?: boolean };

export type BookingHostAvatarProps = { host: BookingHost; currentUserId: string; size?: "small" | "medium" };

export type BookingHostMatch = { host: BookingHost | null; error: string };

export type BookingEditorSection = "details" | "availability" | "form" | "emails";
