import type { BusyInterval } from "./external-utils";

export type ExternalCalendar = {
	id: string;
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
};

export type ExternalCalendarView = Omit<ExternalCalendar, "url" | "busy"> & { times: number };

/** Replaced in tests. */
export type ExternalNet = {
	fetch?: (url: string, init: RequestInit) => Promise<Response>;
	resolve?: (hostname: string) => Promise<void>;
};
