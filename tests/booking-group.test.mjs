import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-group-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
			export { findByToken, recordBooking, rescheduleBooking } from "./src/lib/booking/bookings.ts";
			export { availableBookingSlots } from "./src/lib/booking/availability.ts";
			export { saveOptions } from "./src/lib/booking/options.ts";
			export * from "./src/lib/booking/options-utils.ts";
		`,
		resolveDir: root,
		sourcefile: "group-entry.ts",
	},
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

const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => `${day}T${time}:00.000Z`;
const event = {
	id: "book_1", userId: "host", hostIds: ["host"], name: "Turma", location: "Sala", color: "#2563eb", timeZone: "UTC", durationMinutes: 60,
	weekdays: [0, 1, 2, 3, 4, 5, 6], startTime: "09:00", endTime: "17:00", timeRanges: [{ startTime: "09:00", endTime: "17:00" }],
};

async function fixture(t, seats) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	const env = { DB: database };
	await lib.saveOptions(lib.getDb(env), event.id, "host", lib.readOptions({ seats }));
	return env;
}

const book = (env, email, from, to) => lib.createBookedCalendarEvents(env, event, "Ana", email, at(from), at(to));
const slotAt = async (env, time) => (await lib.availableBookingSlots(env, event)).find((slot) => slot.startsAt === at(time));

test("a group time stays open until its seats are taken", async (t) => {
	const env = await fixture(t, 3);
	assert.equal(await book(env, "a@example.net", "10:00", "11:00"), true);
	assert.equal((await slotAt(env, "10:00")).seatsLeft, 2);
	// Overlapping times of the same type stay closed: the host is in the group meeting.
	assert.equal(await slotAt(env, "10:30"), undefined);
	assert.equal(await book(env, "x@example.net", "10:30", "11:30"), false);
	assert.equal(await book(env, "b@example.net", "10:00", "11:00"), true);
	assert.equal(await book(env, "c@example.net", "10:00", "11:00"), true);
	assert.equal(await book(env, "d@example.net", "10:00", "11:00"), false);
	assert.equal(await slotAt(env, "10:00"), undefined);
});

test("one to one keeps refusing the same time", async (t) => {
	const env = await fixture(t, 1);
	assert.equal(await book(env, "a@example.net", "10:00", "11:00"), true);
	assert.equal(await book(env, "b@example.net", "10:00", "11:00"), false);
	assert.equal(await slotAt(env, "10:00"), undefined);
});

test("moving into a group time needs a free seat there", async (t) => {
	const env = await fixture(t, 2);
	const make = async (email, from, to) => {
		const calendarIds = [];
		await lib.createBookedCalendarEvents(env, event, "Ana", email, at(from), at(to), [], "", calendarIds);
		const record = await lib.recordBooking(env, { event, guestName: "Ana", guestEmail: email, guestEmails: [], phone: "", details: "", startsAt: at(from), endsAt: at(to), calendarIds, locale: "pt-BR" });
		return lib.findByToken(lib.getDb(env), record.token);
	};
	await make("a@example.net", "10:00", "11:00");
	const other = await make("b@example.net", "13:00", "14:00");
	const third = await make("c@example.net", "15:00", "16:00");
	assert.ok(await lib.rescheduleBooking(env, event, other, at("10:00"), at("11:00")));
	assert.equal(await lib.rescheduleBooking(env, event, third, at("10:00"), at("11:00")), null);
});

test("choices are cleaned", () => {
	assert.deepEqual(lib.readOptions({ durations: [30, 7, 30, 90], locations: [" Zoom ", "", "Zoom"], seats: 7, guests: false }), { durations: [30, 90], locations: ["Zoom"], seats: 1, guests: false, meet: false });
	assert.deepEqual(lib.readOptions(undefined), lib.DEFAULT_OPTIONS);
	assert.deepEqual(lib.durationChoices(45, lib.readOptions({ durations: [30] })), [30, 45]);
	assert.deepEqual(lib.locationChoices("", lib.readOptions({ locations: ["Online"] })), ["Online"]);
});
