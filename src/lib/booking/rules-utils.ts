import type { BookingRules, TimeOff } from "./rules-types";

export const DEFAULT_BOOKING_RULES: BookingRules = { noticeMinutes: 60, windowDays: 60, stepMinutes: 15, bufferBefore: 0, bufferAfter: 0, dailyLimit: 0, weeklyLimit: 0, monthlyLimit: 0, clientLimit: 0, lookBusy: 0, lookBusyDays: 0, changeNoticeMinutes: 0, requireApproval: 0, verifyEmail: 0, waitlist: 0, inviteOnly: 0 };
export const MAX_TIME_OFF = 100;

const LIMITS: Record<keyof BookingRules, [min: number, max: number]> = {
	noticeMinutes: [0, 30 * 24 * 60],
	windowDays: [1, 180],
	stepMinutes: [5, 240],
	bufferBefore: [0, 240],
	bufferAfter: [0, 240],
	dailyLimit: [0, 100],
	weeklyLimit: [0, 500],
	monthlyLimit: [0, 2000],
	clientLimit: [0, 20],
	lookBusy: [0, 80],
	lookBusyDays: [0, 80],
	changeNoticeMinutes: [0, 30 * 24 * 60],
	requireApproval: [0, 1],
	verifyEmail: [0, 1],
	waitlist: [0, 1],
	inviteOnly: [0, 1],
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

const DAY_MS = 86_400_000;

/** First day of the period holding `localDate` and of the next one. Weeks start on Monday. */
export function periodBounds(localDate: string, period: "day" | "week" | "month"): [string, string] {
	const day = new Date(`${localDate}T00:00:00Z`);
	const iso = (value: Date) => value.toISOString().slice(0, 10);
	if (period === "month") return [`${localDate.slice(0, 7)}-01`, iso(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1)))];
	const start = period === "week" ? day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS : day.getTime();
	return [iso(new Date(start)), iso(new Date(start + (period === "week" ? 7 : 1) * DAY_MS))];
}

/**
 * Whether "look busy" hides this time. The same time always gets the same answer, so what the page
 * showed is still there when the person books it.
 */
export function hiddenToLookBusy(key: string, percent: number): boolean {
	return percent > 0 && spread(key) % 100 < percent;
}

/** The same key always gives the same number, and similar keys give unrelated ones. */
function spread(key: string): number {
	let hash = 2166136261;
	for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
	// The last mixing step spreads keys that differ in one character.
	hash ^= hash >>> 15;
	hash = Math.imul(hash, 2246822507);
	return (hash ^ (hash >>> 13)) >>> 0;
}

/**
 * Whether "look busy" closes this whole date. The share is taken week by week, among the weekdays the type offers.
 * What does not divide into whole days carries to the following weeks, so 10% of five days closes one day every
 * other week and 50% alternates two and three: over time the share closed is the one chosen.
 */
export function dayHiddenToLookBusy(eventId: string, localDate: string, weekdays: number[], percent: number): boolean {
	if (percent <= 0) return false;
	const monday = Date.parse(`${periodBounds(localDate, "week")[0]}T00:00:00Z`);
	const week = Array.from({ length: 7 }, (_, index) => new Date(monday + index * DAY_MS))
		.filter((day) => weekdays.includes(day.getUTCDay()))
		.map((day) => day.toISOString().slice(0, 10));
	const order = week.map((date) => ({ date, rank: spread(`${eventId}:day:${date}`) })).sort((a, b) => a.rank - b.rank);
	const number = Math.floor(monday / (7 * DAY_MS));
	const closedBefore = (weeks: number) => Math.floor((weeks * week.length * percent + 50) / 100);
	return order.slice(0, closedBefore(number + 1) - closedBefore(number)).some((day) => day.date === localDate);
}

export const isDayOff = (localDate: string, periods: TimeOff[]) => periods.some((period) => localDate >= period.from && localDate <= period.to);
