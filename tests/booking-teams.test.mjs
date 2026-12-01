import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "booking-teams-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export * as schema from "./src/db/schema/index.ts";
export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
export { availableBookingSlots } from "./src/lib/booking/availability.ts";
export { recordBooking, rescheduleBooking } from "./src/lib/booking/bookings.ts";
export { assignedHost } from "./src/lib/booking/teams.ts";
export { saveOptions } from "./src/lib/booking/options.ts";
export { readOptions } from "./src/lib/booking/options-utils.ts";
`, resolveDir: root, loader: "ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent" });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

async function fixture(t, options) {
	const folder = mkdtempSync(join(directory, "db-"));
	const DB = new lib.SqliteDatabase(join(folder, "app.db"));
	t.after(() => DB.db.close());
	await lib.applyMigrations(DB, join(root, "drizzle", "migrations"));
	const env = { DB };
	const db = lib.getDb(env);
	for (const id of ["ana", "bia"]) await db.insert(lib.schema.users).values({ id, email: `${id}@exemplo.com.br`, name: id, passwordHash: "x" });
	await lib.saveOptions(db, "type", "ana", lib.readOptions(options));
	const event = { id: "type", userId: "ana", name: "Consulta", description: "", location: "", color: "blue", durationMinutes: 30, timeZone: "UTC", weekdays: [0, 1, 2, 3, 4, 5, 6], startTime: "09:00", endTime: "11:00", timeRanges: [{ startTime: "09:00", endTime: "11:00" }], hostIds: ["ana", "bia"] };
	const slots = async (host = event) => (await lib.availableBookingSlots(env, host, 5)).map((slot) => slot);
	const book = async (slot, guest) => {
		const ids = [];
		const booked = await lib.createBookedCalendarEvents(env, event, guest, `${guest}@exemplo.com.br`, slot.startsAt, slot.endsAt, [], "", ids);
		if (!booked) return null;
		const record = await lib.recordBooking(env, { event, guestName: guest, guestEmail: `${guest}@exemplo.com.br`, guestEmails: [], phone: "", details: "", startsAt: slot.startsAt, endsAt: slot.endsAt, calendarIds: ids, locale: "pt-BR" });
		const rows = (await db.select().from(lib.schema.calendarEvents)).filter((row) => ids.includes(row.id));
		return { record, hosts: rows.map((row) => row.userId), ids };
	};
	return { env, db, event, slots, book };
}

test("a lunch break takes out every time that touches it", async (t) => {
	const { env, event } = await fixture(t, { lunch: { start: "11:00", end: "12:00" } });
	const offered = (await lib.availableBookingSlots(env, { ...event, hostIds: ["ana"], timeRanges: [{ startTime: "09:00", endTime: "14:00" }] }, 3)).filter((slot) => slot.localDate === (event.day ?? slot.localDate));
	const times = [...new Set(offered.map((slot) => slot.time))];
	for (const time of ["10:30", "12:00", "13:30"]) assert.ok(times.includes(time), time);
	for (const time of ["10:45", "11:00", "11:30", "11:45"]) assert.ok(!times.includes(time), time);
	assert.equal(lib.readOptions({ lunch: { start: "12:00", end: "11:00" } }).lunch, undefined);
	assert.equal(lib.readOptions({ lunch: { start: "12:10", end: "13:00" } }).lunch, undefined);
	assert.deepEqual(lib.readOptions({ lunch: { start: "12:00", end: "13:00" } }).lunch, { start: "12:00", end: "13:00" });
});

test("rotating, each booking goes to one free host and the time stays open while someone is free", async (t) => {
	const { db, slots, book } = await fixture(t, { rotate: true, seats: 5 });
	const [first, , , other] = await slots();
	const one = await book(first, "um");
	assert.deepEqual(one.hosts, ["ana"]);
	assert.equal((await lib.assignedHost(db, one.record.id)).name, "ana");
	assert.ok((await slots()).some((slot) => slot.startsAt === first.startsAt));
	const two = await book(first, "dois");
	assert.deepEqual(two.hosts, ["bia"]);
	assert.ok(!(await slots()).some((slot) => slot.startsAt === first.startsAt));
	assert.equal(await book(first, "tres"), null);
	// One each so far: the tie goes back to the first of the list, and then the other one is the least busy.
	assert.deepEqual((await book(other, "quatro")).hosts, ["ana"]);
	const later = (await slots()).at(-1);
	assert.deepEqual((await book(later, "cinco")).hosts, ["bia"]);
});

test("moving a rotated booking keeps its host and ignores the others' calendars", async (t) => {
	const { env, db, event, slots, book } = await fixture(t, { rotate: true });
	const [first, , , other] = await slots();
	const one = await book(first, "um");
	await db.insert(lib.schema.calendarEvents).values({ id: "busy-bia", userId: "bia", title: "x", startsAt: new Date(other.startsAt), endsAt: new Date(other.endsAt) });
	const [booking] = await db.select().from(lib.schema.bookings);
	const offered = await lib.availableBookingSlots(env, event, 5, one.ids);
	assert.ok(offered.some((slot) => slot.startsAt === other.startsAt));
	assert.ok(await lib.rescheduleBooking(env, event, booking, other.startsAt, other.endsAt));
	const [moved] = (await db.select().from(lib.schema.calendarEvents)).filter((row) => row.id === one.ids[0]);
	assert.deepEqual([moved.userId, moved.startsAt.toISOString()], ["ana", other.startsAt]);
});

test("without rotation every host still gets the meeting", async (t) => {
	const { db, slots, book } = await fixture(t, {});
	const [first] = await slots();
	const one = await book(first, "um");
	assert.deepEqual(one.hosts.sort(), ["ana", "bia"]);
	assert.equal(await lib.assignedHost(db, one.record.id), null);
	assert.equal(await book(first, "dois"), null);
});
