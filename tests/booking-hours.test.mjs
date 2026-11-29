import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-hours-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	stdin: { contents: 'export * from "./src/lib/booking/hours-utils.ts"; export { parseBookingEventInput } from "./src/lib/booking/utils.ts"; export { openRangesForDay } from "./src/app/(calendar)/calendar/open-hours-utils.ts";', resolveDir: root, loader: "ts" },
	outfile: join(outDir, "hours.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", tsconfig: join(root, "tsconfig.json"),
});
const hours = await import(pathToFileURL(join(outDir, "hours.mjs")).href);
const range = (startTime, endTime) => ({ startTime, endTime });
// 2030-03-04 is a Monday, 2030-03-09 a Saturday.
const weekly = [range("09:00", "12:00")];

test("a listed date replaces the weekly hours, opening or closing it", () => {
	const dates = [{ date: "2030-03-04", ranges: [] }, { date: "2030-03-09", ranges: [range("14:00", "15:00")] }];
	assert.deepEqual(hours.hoursForDate("2030-03-04", [1], weekly, dates), []);
	assert.deepEqual(hours.hoursForDate("2030-03-09", [1], weekly, dates), [range("14:00", "15:00")]);
	assert.deepEqual(hours.hoursForDate("2030-03-11", [1], weekly, dates), weekly);
	assert.deepEqual(hours.hoursForDate("2030-03-12", [1], weekly, dates), []);
});

test("dates and ranges that make no sense are refused", () => {
	assert.equal(hours.readDates([{ date: "2030-02-30", ranges: [] }]), null);
	assert.equal(hours.readDates([{ date: "2030-13-01", ranges: [] }]), null);
	assert.equal(hours.readDates([{ date: "2030-03-04", ranges: [range("12:00", "09:00")] }]), null);
	assert.equal(hours.readDates([{ date: "2030-03-04", ranges: [range("09:00", "11:00"), range("10:00", "12:00")] }]), null);
	assert.equal(hours.readDates([{ date: "2030-03-04", ranges: [range("09:10", "11:00")] }]), null);
	assert.equal(hours.readDates([{ date: "2030-03-04", ranges: [] }, { date: "2030-03-04", ranges: [] }]), null);
	assert.deepEqual(hours.readDates([{ date: "2030-03-04", ranges: [range("14:00", "15:00"), range("09:00", "10:00")] }])[0].ranges.map((item) => item.startTime), ["09:00", "14:00"]);
	assert.equal(hours.readSchedule({ name: " ", weekdays: [1], timeRanges: weekly }), null);
	assert.equal(hours.readSchedule({ name: "A", weekdays: [], timeRanges: weekly }), null);
	assert.deepEqual(hours.readSchedules([{ id: "s1", name: "Manhãs", weekdays: [3, 1], timeRanges: weekly }, { name: "sem id", weekdays: [1], timeRanges: weekly }]), [{ id: "s1", name: "Manhãs", weekdays: [1, 3], timeRanges: weekly }]);
});

test("a type may be open only on chosen dates, but not on no day at all", () => {
	const input = { name: "Plantão", slug: "plantao", durationMinutes: 30, weekdays: [], timeRanges: weekly, timeZone: "America/Sao_Paulo", enabled: true };
	assert.equal(hours.parseBookingEventInput(input), null);
	assert.equal(hours.parseBookingEventInput({ ...input, dates: [{ date: "2030-03-09", ranges: [] }] }), null);
	assert.ok(hours.parseBookingEventInput({ ...input, dates: [{ date: "2030-03-09", ranges: weekly }] }));
});

test("the calendar paints a date's own hours", () => {
	const type = { enabled: true, weekdays: "[1]", startTime: "09:00", endTime: "12:00", timeRanges: JSON.stringify(weekly), timeZone: "UTC", dates: [{ date: "2030-03-09", ranges: [range("14:00", "15:00")] }, { date: "2030-03-04", ranges: [] }] };
	const painted = (day) => hours.openRangesForDay([type], new Date(`${day}T00:00:00Z`), new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000), "UTC");
	assert.deepEqual(painted("2030-03-09"), [{ start: 840, end: 900 }]);
	assert.deepEqual(painted("2030-03-04"), []);
	assert.deepEqual(painted("2030-03-11"), [{ start: 540, end: 720 }]);
});
