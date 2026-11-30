import type { BookingOptions } from "./options-types";
import { readBookingPrice } from "./payments/utils";

export const EXTRA_DURATIONS = [15, 30, 45, 60, 90, 120, 180];
export const SEAT_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50];
export const MAX_LOCATIONS = 5;
export const LOCATION_MAX = 240;

export const DEFAULT_OPTIONS: BookingOptions = { durations: [], locations: [], seats: 1, guests: true, meet: false };

export function readOptions(input: unknown): BookingOptions {
	const value = (input ?? {}) as Record<string, unknown>;
	const durations = Array.isArray(value.durations) ? [...new Set(value.durations.filter((minutes): minutes is number => EXTRA_DURATIONS.includes(minutes as number)))].sort((a, b) => a - b) : [];
	const locations = Array.isArray(value.locations)
		? [...new Set(value.locations.filter((place): place is string => typeof place === "string").map((place) => place.replace(/\s+/g, " ").trim().slice(0, LOCATION_MAX)).filter(Boolean))].slice(0, MAX_LOCATIONS)
		: [];
	return {
		...(typeof value.campaignId === "string" ? { campaignId: value.campaignId.slice(0, 80) } : {}),
		durations,
		locations,
		// A group time belongs to everyone at once, so it does not rotate.
		seats: value.rotate !== true && SEAT_OPTIONS.includes(value.seats as number) ? (value.seats as number) : 1,
		...(value.rotate === true ? { rotate: true } : {}),
		guests: value.guests !== false,
		meet: value.meet === true && value.video !== "teams" && value.video !== "zoom",
		...(value.video === "teams" || value.video === "zoom" ? { video: value.video } : {}),
		...(readBookingPrice(value.payment) ? { payment: readBookingPrice(value.payment)! } : {}),
	};
}

/** What the guest may pick: the type's own value first. */
export const durationChoices = (base: number, options: BookingOptions) => [...new Set([base, ...options.durations])].sort((a, b) => a - b);
export const locationChoices = (base: string, options: BookingOptions) => [...new Set([base, ...options.locations].filter(Boolean))];
