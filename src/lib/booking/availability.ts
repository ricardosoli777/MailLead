import { and, inArray, isNull, lt, or, gt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEventOverrides, calendarEvents } from "@/db/schema";
import { chunkIds } from "@/lib/calendar/chunks";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { parseCalendarRepeatDays, parseExcludedOccurrences } from "@/lib/calendar/recurrence";
import { BOOKED_PREFIX } from "./home-utils";
import { getExternalBusy } from "./external";
import { getDates } from "./hours";
import { getOptions } from "./options";
import { hoursForDate } from "./hours-utils";
import { getBookingRules, getTimeOff } from "./rules";
import { isDayOff, lookBusy, periodBounds } from "./rules-utils";
import { slotFromLocalDate, timeToMinutes } from "./utils";
import type { BookingEventRecord, ExistingCalendarEvent } from "./types";
import { hostsOfMeetings, isRotating } from "./teams";

function validBookingInterval(value: unknown): number {
	return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 999 ? (value as number) : 1;
}

function daysInMonthUtc(year: number, month: number): number {
	return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Day of the month of the nth `weekday` (0-6): week 1-5 from the first, -1 is the last; a missing week falls back to the last one. */
function nthWeekdayOfMonth(year: number, month: number, weekday: number, week: number): number {
	const dim = daysInMonthUtc(year, month);
	if (week === -1) {
		const lastDow = new Date(Date.UTC(year, month, dim)).getUTCDay();
		return dim - ((lastDow - weekday + 7) % 7);
	}
	const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
	let date = 1 + ((weekday - firstDow + 7) % 7) + (week - 1) * 7;
	while (date > dim) date -= 7;
	return date;
}

type BookingOverride = { occurrenceMs: number; startsAt: Date; endsAt: Date };

/** Whether the rule of `event` has an occurrence on the wall-clock day `day` (UTC-midnight wall fields of its zone). */
function ruleOccursOnDay(event: ExistingCalendarEvent, day: Date, firstWall: Date, interval: number): boolean {
	const days = Math.round((Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - Date.UTC(firstWall.getUTCFullYear(), firstWall.getUTCMonth(), firstWall.getUTCDate())) / 86_400_000);
	if (days < 0) return false;
	const months = (day.getUTCFullYear() - firstWall.getUTCFullYear()) * 12 + day.getUTCMonth() - firstWall.getUTCMonth();
	if (event.repeat === "daily") return days % interval === 0;
	if (event.repeat === "weekly") return days % (7 * interval) === 0;
	// A listed-days repeat steps day by day, so its interval is always 1.
	if (event.repeat === "weekdays") return parseCalendarRepeatDays(event.repeatDays).includes(day.getUTCDay());
	if (event.repeat === "yearly") {
		const years = day.getUTCFullYear() - firstWall.getUTCFullYear();
		if (years < 0 || years % interval !== 0 || day.getUTCMonth() !== firstWall.getUTCMonth()) return false;
		// February 29 clamps to February 28 outside leap years, like the calendar.
		return day.getUTCDate() === Math.min(firstWall.getUTCDate(), daysInMonthUtc(day.getUTCFullYear(), day.getUTCMonth()));
	}
	if (event.repeat === "monthly") {
		if (months < 0 || months % interval !== 0) return false;
		const dim = daysInMonthUtc(day.getUTCFullYear(), day.getUTCMonth());
		if (Number.isInteger(event.repeatWeekday) && (event.repeatWeekday as number) >= 0 && (event.repeatWeekday as number) <= 6
			&& Number.isInteger(event.repeatWeek) && (((event.repeatWeek as number) >= 1 && (event.repeatWeek as number) <= 5) || event.repeatWeek === -1)) {
			return day.getUTCDate() === nthWeekdayOfMonth(day.getUTCFullYear(), day.getUTCMonth(), event.repeatWeekday as number, event.repeatWeek as number);
		}
		return day.getUTCDate() === Math.min(event.repeatAnchorDay ?? firstWall.getUTCDate(), dim);
	}
	return false;
}

function repeatsDuring(event: ExistingCalendarEvent, start: Date, end: Date, overrides?: BookingOverride[]): boolean {
	const first = event.startsAt;
	const duration = event.endsAt.getTime() - first.getTime();
	if (event.repeat === "none") return first < end && event.endsAt > start;
	const zone = event.timeZone || "UTC";
	const interval = event.repeat === "weekdays" ? 1 : validBookingInterval(event.repeatInterval);
	const firstWall = zonedDateFields(first, zone);
	const candidate = zonedDateFields(new Date(start.getTime() - duration), zone);
	const excluded = new Set(parseExcludedOccurrences(event.excludedOccurrences));
	const byMs = new Map((overrides ?? []).map((override) => [override.occurrenceMs, override]));
	// Occurrences already decided below; an exclusion wins even over a moved override, like the calendar.
	const decided = new Set<number>();
	for (let offset = 0; offset < Math.ceil(duration / 86_400_000) + 2; offset++) {
		const day = new Date(candidate);
		day.setUTCDate(day.getUTCDate() + offset);
		day.setUTCHours(firstWall.getUTCHours(), firstWall.getUTCMinutes(), firstWall.getUTCSeconds(), firstWall.getUTCMilliseconds());
		if (!ruleOccursOnDay(event, day, firstWall, interval)) continue;
		const occurrence = dateFromZonedFields(day, zone);
		if (occurrence < first || (event.repeatUntil && occurrence >= event.repeatUntil) || excluded.has(occurrence.getTime())) {
			decided.add(occurrence.getTime());
			continue;
		}
		decided.add(occurrence.getTime());
		// A moved occurrence blocks at its override time, not its original time.
		const override = byMs.get(occurrence.getTime());
		const blockedStart = override?.startsAt ?? occurrence;
		const blockedEnd = override ? override.endsAt : new Date(occurrence.getTime() + duration);
		if (blockedStart < end && blockedEnd > start) return true;
	}
	// Extra occurrences (RDATEs) block at their own times.
	for (const override of byMs.values()) {
		if (excluded.has(override.occurrenceMs) || decided.has(override.occurrenceMs)) continue;
		if (override.startsAt < end && override.endsAt > start) return true;
	}
	return false;
}

type BookingSlotOffer = { startsAt: string; endsAt: string; localDate: string; time: string; seatsLeft?: number };

/**
 * Offers the times of the type's rules; `days` may shorten how far ahead they go. The owner sees every free
 * time; the public may see some as booked, which are collected in `booked` and never offered.
 */
export async function availableBookingSlots(env: CloudflareEnv, event: BookingEventRecord, days?: number, ignoreIds: string[] = [], forOwner = false, booked?: BookingSlotOffer[]): Promise<BookingSlotOffer[]> {
	const times = new Map<string, Set<string>>();
	const free = await freeBookingSlots(env, event, days, ignoreIds, times);
	if (forOwner) return free;
	const split = lookBusy(event.id, event.weekdays, await getBookingRules(getDb(env), event.id), free, times);
	booked?.push(...split.booked);
	return split.open;
}

/** What is really free. `times` receives every time the rules allow on each date, free or not. */
async function freeBookingSlots(env: CloudflareEnv, event: BookingEventRecord, days: number | undefined, ignoreIds: string[], times: Map<string, Set<string>>): Promise<BookingSlotOffer[]> {
	if (await isRotating(getDb(env), event)) {
		// Moving a meeting keeps its host; a new one may go to whoever is free.
		const holders = await hostsOfMeetings(getDb(env), ignoreIds);
		const lists = await Promise.all((holders.length ? holders : event.hostIds).map((hostId) => freeBookingSlots(env, { ...event, hostIds: [hostId] }, days, ignoreIds, times)));
		const offers = new Map(lists.flat().map((slot) => [slot.startsAt, slot]));
		return [...offers.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
	}
	const now = new Date();
	const rules = await getBookingRules(getDb(env), event.id);
	const { seats, lunch } = await getOptions(getDb(env), event.id);
	const lunchFrom = lunch ? timeToMinutes(lunch.start) : 0;
	const lunchTo = lunch ? timeToMinutes(lunch.end) : 0;
	const timeOff = await getTimeOff(getDb(env), event.hostIds);
	const dates = await getDates(getDb(env), event.id);
	// What the hosts' external calendars have as busy.
	const external = await getExternalBusy(env, event.hostIds);
	if (external.closed) return [];
	const horizon = Math.min(days ?? rules.windowDays, rules.windowDays);
	const earliest = now.getTime() + rules.noticeMinutes * 60_000;
	const before = rules.bufferBefore * 60_000;
	const after = rules.bufferAfter * 60_000;
	const today = zonedDateFields(now, event.timeZone);
	today.setUTCHours(0, 0, 0, 0);
	const end = new Date(now.getTime() + (horizon + 2) * 86_400_000);
	// A day back for the rest time and today's limit; further back to count the week or month under way.
	const since = new Date(now.getTime() - (rules.monthlyLimit ? 32 : rules.weeklyLimit ? 8 : 1) * 86_400_000);
	const rows = await getDb(env).select().from(calendarEvents).where(and(inArray(calendarEvents.userId, event.hostIds), lt(calendarEvents.startsAt, end), or(gt(calendarEvents.endsAt, since), ne(calendarEvents.repeat, "none")), or(isNull(calendarEvents.responseStatus), ne(calendarEvents.responseStatus, "needs-action"))));
	const existing = rows.filter((row) => !ignoreIds.includes(row.id));
	// Moved/extra occurrences block at their override time: one map for the whole host set, in D1-safe chunks.
	const overridesById = new Map<string, BookingOverride[]>();
	if (existing.length) {
		const db = getDb(env);
		for (const chunk of chunkIds(existing.map((row) => row.id))) {
			const rows = await db.select().from(calendarEventOverrides).where(inArray(calendarEventOverrides.eventId, chunk));
			for (const row of rows) {
				const list = overridesById.get(row.eventId) ?? [];
				list.push({ occurrenceMs: row.occurrenceMs, startsAt: row.startsAt, endsAt: row.endsAt });
				overridesById.set(row.eventId, list);
			}
		}
	}
	const limits = ([["day", rules.dailyLimit], ["week", rules.weeklyLimit], ["month", rules.monthlyLimit]] as const).filter(([, limit]) => limit > 0);
	const booked = new Map<string, number>();
	const countKey = (period: "day" | "week" | "month", date: string) => `${period}:${periodBounds(date, period)[0]}`;
	if (limits.length) {
		for (const row of existing) {
			// One row per host: counting the first host counts each booking once.
			if (row.userId !== event.hostIds[0] || !row.description.startsWith(BOOKED_PREFIX) || !row.title.startsWith(`${event.name} com `)) continue;
			const date = zonedDateFields(row.startsAt, event.timeZone).toISOString().slice(0, 10);
			for (const [period] of limits) booked.set(countKey(period, date), (booked.get(countKey(period, date)) ?? 0) + 1);
		}
	}
	const slots: BookingSlotOffer[] = [];
	const ofThisType = (row: ExistingCalendarEvent) => row.repeat === "none" && row.description.startsWith(BOOKED_PREFIX) && row.title.startsWith(`${event.name} com `);
	for (let offset = 0; offset < horizon; offset++) {
		const day = new Date(today);
		day.setUTCDate(day.getUTCDate() + offset);
		const localDate = day.toISOString().slice(0, 10);
		const hours = hoursForDate(localDate, event.weekdays, event.timeRanges, dates);
		if (!hours.length) continue;
		// A date with its own hours is judged by them, whatever its weekday.
		const onThisDay = { ...event, weekdays: [day.getUTCDay()], timeRanges: hours };
		if (isDayOff(localDate, timeOff) || limits.some(([period, limit]) => (booked.get(countKey(period, localDate)) ?? 0) >= limit)) continue;
		for (const range of hours) for (let minute = timeToMinutes(range.startTime); minute + event.durationMinutes <= timeToMinutes(range.endTime); minute += rules.stepMinutes) {
			const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
			const slot = slotFromLocalDate(onThisDay, localDate, time);
			// No time may touch the break, whatever hours the day has.
			if (lunch && minute < lunchTo && minute + event.durationMinutes > lunchFrom) continue;
			if (!slot) continue;
			times.set(localDate, (times.get(localDate) ?? new Set()).add(slot.startsAt.toISOString()));
			if (slot.startsAt.getTime() < earliest) continue;
			if (external.busy.some(([from, to]) => from * 1000 < slot.endsAt.getTime() + after && to * 1000 > slot.startsAt.getTime() - before)) continue;
			// People already in this very group time do not block it until every seat is taken.
			const sameTime = seats > 1 ? existing.filter((row) => ofThisType(row) && row.startsAt.getTime() === slot.startsAt.getTime() && row.endsAt.getTime() === slot.endsAt.getTime()) : [];
			const taken = sameTime.filter((row) => row.userId === event.hostIds[0]).length;
			if (seats > 1 && taken >= seats) continue;
			const blocking = sameTime.length ? existing.filter((row) => !sameTime.includes(row)) : existing;
			if (blocking.some((calendarEvent) => repeatsDuring(calendarEvent, new Date(slot.startsAt.getTime() - before), new Date(slot.endsAt.getTime() + after), overridesById.get(calendarEvent.id)))) continue;
			slots.push({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), localDate, time, ...(seats > 1 ? { seatsLeft: seats - taken } : {}) });
		}
	}
	return slots;
}
