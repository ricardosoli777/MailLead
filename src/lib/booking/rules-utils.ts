import type { BookingRules, TimeOff } from "./rules-types";

export const DEFAULT_BOOKING_RULES: BookingRules = { noticeMinutes: 60, windowDays: 60, stepMinutes: 15, bufferBefore: 0, bufferAfter: 0, dailyLimit: 0, weeklyLimit: 0, monthlyLimit: 0, clientLimit: 0, bookedMin: 0, bookedMax: 0, fullDays: 0, changeNoticeMinutes: 0, requireApproval: 0, verifyEmail: 0, waitlist: 0, inviteOnly: 0 };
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
	bookedMin: [0, 8],
	bookedMax: [0, 8],
	fullDays: [0, 6],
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

/*
 * Looking busy. Every choice comes from the type and the date, so the page shows the same thing each time it is
 * opened and what it offered is still there when the person books.
 */
function spread(key: string): number {
	let hash = 2166136261;
	for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
	// The last mixing step spreads keys that differ in one character.
	hash ^= hash >>> 15;
	hash = Math.imul(hash, 2246822507);
	return (hash ^ (hash >>> 13)) >>> 0;
}

const ranked = (eventId: string, items: string[]) => items.map((item) => ({ item, rank: spread(`${eventId}:${item}`) })).sort((a, b) => a.rank - b.rank).map((entry) => entry.item);

/** How many times of a date show as booked: `min`, or a number between the two when `max` is higher. */
export function bookedCount(eventId: string, localDate: string, min: number, max: number): number {
	return min + (spread(`${eventId}:count:${localDate}`) % (Math.max(min, max) - min + 1));
}

/** Whether the whole date is one of the week's full days. One offered weekday always stays open. */
export function isFullDay(eventId: string, localDate: string, weekdays: number[], perWeek: number): boolean {
	if (perWeek <= 0) return false;
	const monday = Date.parse(`${periodBounds(localDate, "week")[0]}T00:00:00Z`);
	const week = Array.from({ length: 7 }, (_, index) => new Date(monday + index * DAY_MS))
		.filter((day) => weekdays.includes(day.getUTCDay()))
		.map((day) => day.toISOString().slice(0, 10));
	return ranked(eventId, week).slice(0, Math.min(perWeek, week.length - 1)).includes(localDate);
}

/**
 * Splits the free times into the ones offered and the ones shown as booked. `times` has every time the rules
 * allow on each date, free or not, so a real booking never moves the others around.
 */
export function lookBusy<Slot extends { startsAt: string; localDate: string }>(eventId: string, weekdays: number[], rules: Pick<BookingRules, "bookedMin" | "bookedMax" | "fullDays">, free: Slot[], times: Map<string, Set<string>>): { open: Slot[]; booked: Slot[] } {
	const open: Slot[] = [];
	const booked: Slot[] = [];
	const dates = new Map<string, Slot[]>();
	for (const slot of free) dates.set(slot.localDate, [...(dates.get(slot.localDate) ?? []), slot]);
	for (const [date, slots] of dates) {
		if (isFullDay(eventId, date, weekdays, rules.fullDays)) continue;
		const order = ranked(eventId, [...(times.get(date) ?? [])]);
		const chosen = order.slice(0, bookedCount(eventId, date, rules.bookedMin, rules.bookedMax));
		// A day that is not full always keeps one time to pick.
		if (slots.every((slot) => chosen.includes(slot.startsAt))) chosen.splice(chosen.indexOf(order.filter((time) => slots.some((slot) => slot.startsAt === time)).at(-1) ?? ""), 1);
		for (const slot of slots) (chosen.includes(slot.startsAt) ? booked : open).push(slot);
	}
	return { open, booked };
}

export const isDayOff = (localDate: string, periods: TimeOff[]) => periods.some((period) => localDate >= period.from && localDate <= period.to);
