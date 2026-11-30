import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-schedules-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({ stdin: { contents: 'export { sameHours } from "./src/lib/booking/hours-utils.ts";', resolveDir: root, loader: "ts" }, outfile: join(outDir, "hours.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent" });
const { sameHours } = await import(pathToFileURL(join(outDir, "hours.mjs")).href);
const range = (startTime, endTime) => ({ startTime, endTime });
const base = { weekdays: [1, 3], timeRanges: [range("09:00", "12:00"), range("14:00", "18:00")] };

test("the order days and ranges were picked in does not make hours different", () => {
	assert.equal(sameHours({ weekdays: [3, 1], timeRanges: [range("14:00", "18:00"), range("09:00", "12:00")] }, base), true);
});

test("a changed day or time, or hours that make no sense, are different", () => {
	assert.equal(sameHours({ ...base, weekdays: [1] }, base), false);
	assert.equal(sameHours({ ...base, timeRanges: [range("09:00", "12:00")] }, base), false);
	assert.equal(sameHours({ weekdays: [1, 3], timeRanges: "x" }, { weekdays: [1, 3], timeRanges: "x" }), false);
	assert.equal(sameHours({}, base), false);
});
