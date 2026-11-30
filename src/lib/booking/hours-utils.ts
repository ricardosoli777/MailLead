import type { SavedSchedule, SpecificDate } from "./hours-types";
import type { BookingTimeRange } from "./types";

export const MAX_SPECIFIC_DATES = 60;
export const MAX_SCHEDULES = 20;
const MAX_RANGES = 12;
const TIME = /^([01]\d|2[0-3]):(00|15|30|45)$/;

const isDay = (value: unknown): value is string => {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
};

/** Quarter-hour ranges in order and without overlap, or null. */
export function readRanges(input: unknown): BookingTimeRange[] | null {
	if (!Array.isArray(input) || input.length > MAX_RANGES) return null;
	const ranges: BookingTimeRange[] = [];
	for (const item of input as { startTime?: unknown; endTime?: unknown }[]) {
		const startTime = item?.startTime;
		const endTime = item?.endTime;
		if (typeof startTime !== "string" || typeof endTime !== "string" || !TIME.test(startTime) || !TIME.test(endTime) || endTime <= startTime) return null;
		ranges.push({ startTime, endTime });
	}
	ranges.sort((a, b) => a.startTime.localeCompare(b.startTime));
	return ranges.some((range, index) => index > 0 && range.startTime < ranges[index - 1].endTime) ? null : ranges;
}

export function readDates(input: unknown): SpecificDate[] | null {
	if (!Array.isArray(input) || input.length > MAX_SPECIFIC_DATES) return null;
	const dates = new Map<string, SpecificDate>();
	for (const item of input as { date?: unknown; ranges?: unknown }[]) {
		const ranges = readRanges(item?.ranges);
		if (!isDay(item?.date) || !ranges || dates.has(item.date)) return null;
		dates.set(item.date, { date: item.date, ranges });
	}
	return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function readSchedule(input: unknown): Omit<SavedSchedule, "id"> | null {
	const value = (input ?? {}) as { name?: unknown; weekdays?: unknown; timeRanges?: unknown };
	const name = typeof value.name === "string" ? value.name.trim().slice(0, 60) : "";
	const weekdays = value.weekdays;
	const timeRanges = readRanges(value.timeRanges);
	if (!name || !timeRanges?.length) return null;
	if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) || new Set(weekdays).size !== weekdays.length) return null;
	return { name, weekdays: [...(weekdays as number[])].sort(), timeRanges };
}

export const readSchedules = (input: unknown): SavedSchedule[] =>
	(Array.isArray(input) ? input : []).flatMap((item: { id?: unknown }) => {
		const schedule = readSchedule(item);
		return schedule && typeof item.id === "string" && item.id ? [{ id: item.id, ...schedule }] : [];
	});

/** Whether two sets of weekly hours open the same times, whatever order they were picked in. */
export function sameHours(a: { weekdays?: unknown; timeRanges?: unknown }, b: { weekdays?: unknown; timeRanges?: unknown }): boolean {
	const key = (value: { weekdays?: unknown; timeRanges?: unknown }) => {
		const days = Array.isArray(value.weekdays) ? [...(value.weekdays as number[])].sort() : null;
		const ranges = readRanges(value.timeRanges);
		return days && ranges ? JSON.stringify([days, ranges.map((range) => [range.startTime, range.endTime])]) : null;
	};
	const first = key(a);
	return first !== null && first === key(b);
}

/** The hours of one local date: its own when it has them, else the weekly ones. Empty means closed. */
export function hoursForDate(localDate: string, weekdays: number[], weekly: BookingTimeRange[], dates: SpecificDate[]): BookingTimeRange[] {
	const own = dates.find((item) => item.date === localDate);
	if (own) return own.ranges;
	return weekdays.includes(new Date(`${localDate}T00:00:00Z`).getUTCDay()) ? weekly : [];
}
