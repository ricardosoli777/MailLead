import type { BusyInterval } from "./external-utils";

export type ExternalCalendar = {
	id: string;
	/** Absent for a link; "google" keeps a sealed refresh token in `url`. */
	kind?: "google" | "caldav" | "microsoft";
	name: string;
	host: string;
	/** Sealed. */
	url: string;
	zone: string;
	onError: "keep" | "pause";
	checkedAt: number;
	okAt: number;
	error: string;
	fails: number;
	events: number;
	unusual: number;
	busy: BusyInterval[];
	/** Google authorization is saved, but bookings wait for valid calendar choices and a fresh reading. */
	reviewRequired?: boolean;
	/** Changes whenever Google credentials or choices are replaced, invalidating older reads. */
	revision?: string;
	/** Calendar choices used for the last successful Google reading. */
	settingsRevision?: string;
};

export type ExternalCalendarView = Omit<ExternalCalendar, "url" | "busy"> & { times: number };

/** Replaced in tests. */
export type ExternalNet = {
	fetch?: (url: string, init: RequestInit) => Promise<Response>;
	/** Used for OAuth providers too. */
	resolve?: (hostname: string) => Promise<void>;
};
