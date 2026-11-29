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

test("periods and the share hidden to look busy", () => {
	assert.deepEqual(rules.periodBounds("2030-03-10", "week"), ["2030-03-04", "2030-03-11"]);
	assert.deepEqual(rules.periodBounds("2030-12-31", "month"), ["2030-12-01", "2031-01-01"]);
	assert.deepEqual(rules.periodBounds("2030-02-28", "day"), ["2030-02-28", "2030-03-01"]);
	const keys = Array.from({ length: 1000 }, (_, index) => `book_1:${new Date(index * 900_000).toISOString()}`);
	const hidden = keys.filter((key) => rules.hiddenToLookBusy(key, 40)).length;
	assert.ok(hidden > 320 && hidden < 480, String(hidden));
	assert.equal(keys.filter((key) => rules.hiddenToLookBusy(key, 0)).length, 0);
	assert.equal(rules.hiddenToLookBusy(keys[1], 40), rules.hiddenToLookBusy(keys[1], 40));
});
