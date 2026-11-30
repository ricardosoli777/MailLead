import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-reminders-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: { contents: `export * from "./src/lib/booking/notify-utils.ts";`, resolveDir: root, sourcefile: "reminders-entry.ts" },
	outfile: join(directory, "entry.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node24",
	tsconfig: join(root, "tsconfig.json"),
	packages: "external",
	logLevel: "silent",
});
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const HOUR = 3_600_000;
const start = new Date("2030-01-10T15:00:00Z");
const booking = { id: "bkg_1", startsAt: start, endsAt: new Date(start.getTime() + HOUR), updatedAt: new Date(start.getTime() - 3 * 24 * HOUR) };
const before = (hours) => new Date(start.getTime() - hours * HOUR);

test("each reminder is due from its moment, the nearest one wins when the job ran late", () => {
	assert.equal(lib.dueReminder(booking, [1440, 60], before(30)), null);
	assert.equal(lib.dueReminder(booking, [1440, 60], before(23)), 1440);
	assert.equal(lib.dueReminder(booking, [1440, 60], before(0.5)), 60);
	assert.equal(lib.dueReminder(booking, [1440, 60], start), null);
});

test("a booking made inside a reminder's window skips that reminder", () => {
	const late = { ...booking, updatedAt: before(5) };
	assert.equal(lib.dueReminder(late, [1440, 60], before(4)), null);
	assert.equal(lib.dueReminder(late, [1440, 60], before(0.5)), 60);
});

test("a moved booking gets fresh reminder keys", () => {
	const moved = { ...booking, startsAt: new Date(start.getTime() + 24 * HOUR) };
	assert.notEqual(lib.reminderKey(booking, 60), lib.reminderKey(moved, 60));
	assert.equal(lib.followUpKey(booking), lib.followUpKey(moved));
});

test("the follow-up goes within a day of its moment, never when off", () => {
	const end = booking.endsAt.getTime();
	assert.equal(lib.followUpDue(booking, 0, new Date(end + 5 * HOUR)), false);
	assert.equal(lib.followUpDue(booking, 2, new Date(end + HOUR)), false);
	assert.equal(lib.followUpDue(booking, 2, new Date(end + 3 * HOUR)), true);
	assert.equal(lib.followUpDue(booking, 2, new Date(end + 30 * HOUR)), false);
});

test("saved settings are cleaned", () => {
	assert.deepEqual(lib.readNotify(undefined).reminders, [1440, 60]);
	assert.deepEqual(lib.readNotify({ reminders: [60, 7, 60, 1440, 30, 15], followUpHours: 5 }), { ...lib.DEFAULT_NOTIFY, reminders: [1440, 60, 30], followUpHours: 0, followUpSubject: "", followUpBody: "" });
	assert.equal(lib.readNotify({ followUpSubject: "a\nb" }).followUpSubject, "a b");
});

test("the reminder carries nothing the guest typed", () => {
	const content = { locale: "pt-BR", eventName: "Intro", hostName: "Host", guestName: "COMPRE JA", location: "", startsAt: start, endsAt: booking.endsAt, timeZone: "UTC" };
	const { subject, text } = lib.buildReminder(content);
	assert.ok(!`${subject}${text}`.includes("COMPRE JA"));
	assert.ok(lib.buildFollowUp(content, lib.DEFAULT_NOTIFY).text.includes("COMPRE JA"), "the owner's follow-up may greet by name");
});
