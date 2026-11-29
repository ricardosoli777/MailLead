import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-home-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({ entryPoints: [join(root, "src/lib/booking/home-utils.ts")], outfile: join(outDir, "h.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent" });
const home = await import(pathToFileURL(join(outDir, "h.mjs")).href);

test("only bookings count, the soonest first", () => {
	const now = new Date("2030-01-10T12:00:00Z");
	const day = 86_400_000;
	const row = (id, startsIn, createdAgo, description = "Agendado por Ana (a@example.com)") => ({ id, title: id, description, startsAt: new Date(now.getTime() + startsIn * day), createdAt: new Date(now.getTime() - createdAgo * day) });
	const summary = home.summarizeBookings([row("later", 20, 1), row("soon", 2, 40), row("past", -3, 5), row("mine", 1, 1, "Dentista")], now);
	assert.deepEqual(summary.upcoming.map((item) => item.id), ["soon", "later"]);
	assert.equal(summary.next7Days, 1);
	assert.equal(summary.received30Days, 2);
});
