import type { BookingRules, TimeOff } from "./rules-types";

export const DEFAULT_BOOKING_RULES: BookingRules = { noticeMinutes: 60, windowDays: 60, stepMinutes: 15, bufferBefore: 0, bufferAfter: 0, dailyLimit: 0 };
export const MAX_TIME_OFF = 100;

const LIMITS: Record<keyof BookingRules, [min: number, max: number]> = {
	noticeMinutes: [0, 30 * 24 * 60],
	windowDays: [1, 180],
	stepMinutes: [5, 240],
	bufferBefore: [0, 240],
	bufferAfter: [0, 240],
	dailyLimit: [0, 100],
};

/** Anything missing or out of range falls back to the default of that rule alone. */
export function readRules(input: unknown): BookingRules {
	const value = (input ?? {}) as Record<string, unknown>;
	const rules = { ...DEFAULT_BOOKING_RULES };
	for (const [key, [min, max]] of Object.entries(LIMITS) as [keyof BookingRules, [number, number]][]) {
		const number = value[key];
		if (typeof number === "number" && Number.isInteger(number) && number >= min && number <= max) rules[key] = number;
	}
	return rules;
}

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** Null when a period is not two real dates in order. */
export function readTimeOff(input: unknown): TimeOff[] | null {
	if (!Array.isArray(input) || input.length > MAX_TIME_OFF) return null;
	const periods: TimeOff[] = [];
	for (const item of input as { from?: unknown; to?: unknown }[]) {
		const from = item?.from;
		const to = item?.to || from;
		if (!isDay(from) || !isDay(to) || to < from) return null;
		periods.push({ from, to });
	}
	return periods.sort((a, b) => a.from.localeCompare(b.from));
}

export const isDayOff = (localDate: string, periods: TimeOff[]) => periods.some((period) => localDate >= period.from && localDate <= period.to);
