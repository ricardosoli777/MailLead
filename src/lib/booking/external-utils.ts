/**
 * Reads the busy times out of an external calendar's ICS file. The file comes from outside, so everything is
 * linear and bounded. A file too large to read whole is refused: missing a busy time would double-book.
 */
import { iterIcsLines } from "@/lib/calendar/ics-import";
import { addZonedDays, parseIcsDate, parseIcsDuration, parseProperty, type Property } from "@/lib/calendar/invite";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";

export type BusyInterval = [start: number, end: number];
export type BusyResult = { busy: BusyInterval[]; events: number; unusual: number };

export class ExternalCalendarError extends Error {
	constructor(readonly code: "bad_url" | "unreachable" | "not_calendar" | "too_big" | "unreadable_key" | "limit" | "google_app" | "provider_app" | "reconnect" | "permission" | "expired" | "calendar_unavailable" | "review") {
		super(code);
	}
}

const DAY = 86_400_000;
const MAX_EVENTS = 30_000;
const MAX_STEPS = 3_000_000;
export const MAX_INTERVALS = 1500;
const MAX_DATES = 2000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const KEPT = new Set(["UID", "DTSTART", "DTEND", "DURATION", "RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "STATUS", "TRANSP", "X-MICROSOFT-CDO-BUSYSTATUS"]);

type Raw = Property[];
const first = (raw: Raw, name: string) => raw.find((property) => property.name === name);
const word = (raw: Raw, name: string) => (first(raw, name)?.value ?? "").trim().toUpperCase();

/** The VEVENTs, with only what decides when they are busy. Alarms and other nested blocks are skipped. */
function readEvents(bytes: Uint8Array): Raw[] {
	const events: Raw[] = [];
	let current: Raw | null = null;
	let nested = 0;
	for (const line of iterIcsLines(bytes)) {
		const head = line.slice(0, 6).toUpperCase();
		if (head === "BEGIN:") {
			if (current) nested++;
			else if (line.slice(6).trim().toUpperCase() === "VEVENT") {
				if (events.length >= MAX_EVENTS) throw new ExternalCalendarError("too_big");
				current = [];
				nested = 0;
			}
		} else if (head.startsWith("END:")) {
			if (!current) continue;
			if (nested > 0) nested--;
			else { events.push(current); current = null; }
		} else if (current && nested === 0 && current.length < 100) {
			const name = /^[A-Za-z0-9-]{1,40}/.exec(line)?.[0].toUpperCase();
			const property = name && KEPT.has(name) ? parseProperty(line) : null;
			if (property) current.push(property);
		}
	}
	return events;
}

/** Marked free or canceled: takes no time away. */
const isFree = (raw: Raw) => word(raw, "STATUS") === "CANCELLED" || word(raw, "TRANSP") === "TRANSPARENT" || word(raw, "X-MICROSOFT-CDO-BUSYSTATUS") === "FREE";

function dates(raw: Raw, name: string, zone: string): number[] {
	const out: number[] = [];
	for (const property of raw) {
		if (property.name !== name) continue;
		for (const value of property.value.split(",", MAX_DATES)) {
			const parsed = parseIcsDate({ ...property, value: value.split("/")[0] }, zone);
			if (parsed && out.length < MAX_DATES) out.push(parsed.date.getTime());
		}
	}
	return out;
}

type Rule = {
	freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
	interval: number;
	count: number;
	until: { date: Date; allDay: boolean } | null;
	byDay: { day: number; nth: number }[];
	byMonthDay: number[];
	byMonth: number[];
	bySetPos: number[];
	weekStart: number;
};

const numbers = (text: string | undefined, max: number) => (text ? text.split(",").map(Number).filter((n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= max) : []);

/** Null for the rare rules not expanded here (by hour, by week number and the like). */
function readRule(text: string, zone: string): Rule | null {
	if (text.length > 1000) return null;
	const parts: Record<string, string> = {};
	for (const part of text.split(";")) {
		const eq = part.indexOf("=");
		if (eq > 0) parts[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim().toUpperCase();
	}
	if (Object.keys(parts).some((key) => !["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "BYSETPOS", "WKST"].includes(key))) return null;
	const freq = parts.FREQ as Rule["freq"];
	if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
	const byDay: Rule["byDay"] = [];
	for (const value of parts.BYDAY ? parts.BYDAY.split(",").slice(0, 60) : []) {
		const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(value);
		if (!match) return null;
		byDay.push({ day: WEEKDAYS.indexOf(match[2]), nth: Number(match[1] ?? 0) });
	}
	const bySetPos = numbers(parts.BYSETPOS, 366);
	const byMonth = numbers(parts.BYMONTH, 12);
	const monthly = freq === "MONTHLY" || freq === "YEARLY";
	if (!monthly && (bySetPos.length || byDay.some((item) => item.nth))) return null;
	// "The 20th Monday of the year" counts across months, which is not expanded here.
	if (freq === "YEARLY" && byDay.length && !byMonth.length) return null;
	const until = parts.UNTIL ? parseIcsDate({ name: "UNTIL", params: {}, value: parts.UNTIL }, zone) : null;
	return {
		freq,
		interval: Math.max(1, Math.min(1000, Number(parts.INTERVAL ?? 1) || 1)),
		count: Math.max(0, Math.min(10_000, Number(parts.COUNT ?? 0) || 0)),
		until: until && { date: until.date, allDay: until.allDay },
		byDay,
		byMonthDay: numbers(parts.BYMONTHDAY, 31),
		byMonth,
		bySetPos,
		weekStart: Math.max(0, WEEKDAYS.indexOf(parts.WKST ?? "MO")),
	};
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** The days of one month a monthly or yearly rule falls on. */
function monthDays(rule: Rule, year: number, month: number, startDay: number): Set<number> {
	const length = daysIn(year, month);
	const weekday = (day: number) => new Date(Date.UTC(year, month, day)).getUTCDay();
	const onWeekday = (day: number) => rule.byDay.some((item) => item.day === weekday(day)
		&& (!item.nth || item.nth === Math.floor((day - 1) / 7) + 1 || item.nth === -(Math.floor((length - day) / 7) + 1)));
	let days: number[];
	if (rule.byMonthDay.length) {
		days = rule.byMonthDay.map((day) => (day > 0 ? day : length + day + 1)).filter((day) => day >= 1 && day <= length && (!rule.byDay.length || onWeekday(day))).sort((a, b) => a - b);
	} else if (rule.byDay.length) {
		days = Array.from({ length }, (_, index) => index + 1).filter(onWeekday);
	} else days = startDay <= length ? [startDay] : [];
	if (rule.bySetPos.length) days = rule.bySetPos.map((position) => days[position > 0 ? position - 1 : days.length + position]).filter((day) => day !== undefined);
	return new Set(days);
}

/** The start instants of a series that can reach into the window. `budget` is shared by the whole file. */
function occurrences(rule: Rule, start: Date, zone: string, from: number, to: number, duration: number, budget: { left: number }): number[] {
	const wall = zonedDateFields(start, zone);
	const clock = wall.getTime() - Math.floor(wall.getTime() / DAY) * DAY;
	const startDay = Math.floor(wall.getTime() / DAY);
	const weekOf = (day: number) => Math.floor((day - ((day + 4 - rule.weekStart + 7) % 7)) / 7);
	const out: number[] = [start.getTime()];
	let seen = 1;
	// A counted series has to be walked from its first day; any other can begin where the window does.
	const begin = rule.count ? startDay + 1 : Math.max(startDay + 1, Math.floor((from - duration) / DAY) - 2);
	const last = Math.floor(to / DAY) + 2;
	let cached = "";
	let cachedDays = new Set<number>();
	for (let day = begin; day <= last && !(rule.count && seen >= rule.count); day++) {
		if (--budget.left < 0) throw new ExternalCalendarError("too_big");
		const date = new Date(day * DAY);
		const year = date.getUTCFullYear();
		const month = date.getUTCMonth();
		const monthNumber = month + 1;
		if (rule.byMonth.length && !rule.byMonth.includes(monthNumber)) continue;
		let match = false;
		if (rule.freq === "DAILY") {
			const length = daysIn(year, month);
			match = (day - startDay) % rule.interval === 0
				&& (!rule.byDay.length || rule.byDay.some((item) => item.day === date.getUTCDay()))
				&& (!rule.byMonthDay.length || rule.byMonthDay.some((value) => (value > 0 ? value : length + value + 1) === date.getUTCDate()));
		} else if (rule.freq === "WEEKLY") {
			const days = rule.byDay.length ? rule.byDay.map((item) => item.day) : [wall.getUTCDay()];
			match = (weekOf(day) - weekOf(startDay)) % rule.interval === 0 && days.includes(date.getUTCDay());
		} else {
			const months = (year - wall.getUTCFullYear()) * 12 + month - wall.getUTCMonth();
			const aligned = rule.freq === "MONTHLY"
				? months % rule.interval === 0
				: (year - wall.getUTCFullYear()) % rule.interval === 0 && (rule.byMonth.length > 0 || month === wall.getUTCMonth());
			if (!aligned) continue;
			if (cached !== `${year}-${month}`) {
				cached = `${year}-${month}`;
				cachedDays = monthDays(rule, year, month, wall.getUTCDate());
			}
			match = cachedDays.has(date.getUTCDate());
		}
		if (!match) continue;
		const wallTime = day * DAY + clock;
		// An all-day UNTIL includes its whole day.
		if (rule.until?.allDay && wallTime >= Math.floor(zonedDateFields(rule.until.date, zone).getTime() / DAY + 1) * DAY) break;
		seen++;
		if (wallTime < from - duration - 2 * DAY) continue;
		const instant = dateFromZonedFields(new Date(wallTime), zone).getTime();
		if (rule.until && !rule.until.allDay && instant > rule.until.date.getTime()) break;
		out.push(instant);
		if (out.length > MAX_DATES * 5) throw new ExternalCalendarError("too_big");
	}
	return out;
}

/** `busy` with the `own` times taken out. */
export function subtractIntervals(busy: BusyInterval[], own: BusyInterval[]): BusyInterval[] {
	let rest = busy;
	for (const [from, to] of own) {
		rest = rest.flatMap(([start, end]): BusyInterval[] => {
			if (end <= from || start >= to) return [[start, end]];
			const pieces: BusyInterval[] = [];
			if (start < from) pieces.push([start, from]);
			if (end > to) pieces.push([to, end]);
			return pieces;
		});
	}
	return rest;
}

/** Overlapping and touching times become one. */
export function mergeIntervals(list: BusyInterval[]): BusyInterval[] {
	const merged: BusyInterval[] = [];
	for (const [start, end] of [...list].sort((a, b) => a[0] - b[0])) {
		const last = merged[merged.length - 1];
		if (last && start <= last[1]) last[1] = Math.max(last[1], end);
		else merged.push([start, end]);
	}
	return merged;
}

/** Busy times, in epoch seconds, between `from` and `to`. `zone` reads all-day and zoneless events. */
export function busyFromIcs(bytes: Uint8Array, zone: string, from: number, to: number): BusyResult {
	const events = readEvents(bytes);
	// A changed or removed occurrence replaces the one its series would have had.
	const replaced = new Map<string, number[]>();
	for (const raw of events) {
		const id = first(raw, "RECURRENCE-ID");
		const parsed = id && parseIcsDate(id, zone);
		if (!parsed) continue;
		const uid = first(raw, "UID")?.value.trim() ?? "";
		const list = replaced.get(uid) ?? [];
		list.push(parsed.date.getTime());
		replaced.set(uid, list);
	}
	const busy: BusyInterval[] = [];
	const budget = { left: MAX_STEPS };
	let unusual = 0;
	let counted = 0;
	for (const raw of events) {
		if (isFree(raw)) continue;
		const startProperty = first(raw, "DTSTART");
		const start = startProperty && parseIcsDate(startProperty, zone);
		if (!start) continue;
		const endProperty = first(raw, "DTEND");
		const end = endProperty && parseIcsDate(endProperty, zone);
		const span = parseIcsDuration(first(raw, "DURATION")?.value);
		const days = start.allDay ? Math.min(366, Math.max(1, end ? Math.round((end.date.getTime() - start.date.getTime()) / DAY) : span?.days ?? 1)) : 0;
		const length = start.allDay ? days * DAY : Math.min(366 * DAY, end ? end.date.getTime() - start.date.getTime() : span ? span.days * DAY + span.ms : 0);
		if (length <= 0) continue;
		const zoneOf = start.zone;
		let starts = [start.date.getTime()];
		const rrule = first(raw, "RECURRENCE-ID") ? "" : first(raw, "RRULE")?.value.trim();
		if (rrule) {
			const rule = readRule(rrule, zoneOf);
			if (rule) starts = occurrences(rule, start.date, zoneOf, from, to, length, budget);
			else unusual++;
		}
		if (!first(raw, "RECURRENCE-ID")) {
			starts.push(...dates(raw, "RDATE", zoneOf));
			const excluded = new Set([...dates(raw, "EXDATE", zoneOf), ...(rrule ? replaced.get(first(raw, "UID")?.value.trim() ?? "") ?? [] : [])]);
			if (excluded.size) starts = starts.filter((instant) => !excluded.has(instant));
		}
		let used = false;
		for (const instant of starts) {
			const until = start.allDay ? addZonedDays(new Date(instant), days, zoneOf).getTime() : instant + length;
			if (until <= from || instant >= to) continue;
			used = true;
			busy.push([Math.floor(instant / 1000), Math.ceil(until / 1000)]);
			if (busy.length > 20_000) throw new ExternalCalendarError("too_big");
		}
		if (used) counted++;
	}
	const merged = mergeIntervals(busy);
	if (merged.length > MAX_INTERVALS) throw new ExternalCalendarError("too_big");
	return { busy: merged, events: counted, unusual };
}
