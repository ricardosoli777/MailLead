import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-rules-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({ entryPoints: [join(root, "src/lib/booking/rules-utils.ts")], outfile: join(outDir, "r.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent" });
const rules = await import(pathToFileURL(join(outDir, "r.mjs")).href);

test("a rule out of range keeps its default without losing the others", () => {
	assert.deepEqual(rules.readRules(undefined), rules.DEFAULT_BOOKING_RULES);
	const read = rules.readRules({ noticeMinutes: 1440, windowDays: 9999, stepMinutes: 0, bufferBefore: "10", bufferAfter: 15, dailyLimit: 3 });
	assert.deepEqual(read, { ...rules.DEFAULT_BOOKING_RULES, noticeMinutes: 1440, bufferAfter: 15, dailyLimit: 3 });
});

test("days off must be real dates in order, and both ends are closed", () => {
	assert.equal(rules.readTimeOff([{ from: "2030-02-30", to: "2030-03-01" }]), null);
	assert.equal(rules.readTimeOff([{ from: "2030-03-05", to: "2030-03-01" }]), null);
	const periods = rules.readTimeOff([{ from: "2030-12-24", to: "2031-01-02" }, { from: "2030-03-01" }]);
	assert.deepEqual(periods[0], { from: "2030-03-01", to: "2030-03-01" });
	for (const day of ["2030-03-01", "2030-12-24", "2031-01-02"]) assert.ok(rules.isDayOff(day, periods), day);
	for (const day of ["2030-03-02", "2030-12-23", "2031-01-03"]) assert.ok(!rules.isDayOff(day, periods), day);
});

test("looking busy shows the chosen number of times as booked and keeps one free", () => {
	const dates = Array.from({ length: 28 }, (_, index) => new Date(Date.UTC(2030, 2, 4 + index))).filter((day) => day.getUTCDay() % 6).map((day) => day.toISOString().slice(0, 10));
	const times = new Map(dates.map((date) => [date, new Set(["09", "10", "11", "12", "13", "14"].map((hour) => `${date}T${hour}:00:00.000Z`))]));
	const free = dates.flatMap((localDate) => [...times.get(localDate)].map((startsAt) => ({ localDate, startsAt })));
	const split = (bookedMin, bookedMax, fullDays, slots = free) => rules.lookBusy("type", [1, 2, 3, 4, 5], { bookedMin, bookedMax, fullDays }, slots, times);
	const perDay = (list, date) => list.filter((slot) => slot.localDate === date).length;
	assert.equal(split(0, 0, 0).booked.length, 0);
	for (const date of dates) assert.equal(perDay(split(2, 0, 0).booked, date), 2);
	const varied = split(1, 4, 0);
	const counts = new Set(dates.map((date) => perDay(varied.booked, date)));
	assert.ok(counts.size > 1 && [...counts].every((count) => count >= 1 && count <= 4), [...counts].join());
	assert.deepEqual(split(1, 4, 0), varied);
	// More than the day has still leaves one time to pick, even after real bookings.
	for (const date of dates) assert.equal(perDay(split(8, 8, 0).open, date), 1);
	const one = split(2, 0, 0).booked.filter((slot) => slot.localDate === dates[0]);
	assert.equal(split(2, 0, 0, one).open.length, 1);
	// A real booking leaves the other times as they were.
	const without = free.filter((slot) => slot.startsAt !== split(2, 0, 0).open[0].startsAt);
	assert.deepEqual(split(2, 0, 0, without).booked, split(2, 0, 0).booked);
	for (let week = 0; week < 4; week++) {
		assert.equal(dates.slice(week * 5, week * 5 + 5).filter((date) => rules.isFullDay("type", date, [1, 2, 3, 4, 5], 2)).length, 2);
	}
	assert.equal(rules.isFullDay("type", dates[0], [1], 3), false);
	assert.equal(rules.readRules({ bookedMin: 3, bookedMax: 9 }).bookedMin, 3);
	assert.equal(rules.readRules({ bookedMin: 3, bookedMax: 9 }).bookedMax, 0);
});

test("periods start on Monday and on the first of the month", () => {
	assert.deepEqual(rules.periodBounds("2030-03-10", "week"), ["2030-03-04", "2030-03-11"]);
	assert.deepEqual(rules.periodBounds("2030-12-31", "month"), ["2030-12-01", "2031-01-01"]);
	assert.deepEqual(rules.periodBounds("2030-02-28", "day"), ["2030-02-28", "2030-03-01"]);
});
