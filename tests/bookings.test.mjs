import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-bookings-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
			export * from "./src/lib/booking/bookings.ts";
			export { csvCell } from "./src/lib/booking/export-utils.ts";
			export { buildNotice } from "./src/lib/booking/notices-utils.ts";
		`,
		resolveDir: root,
		sourcefile: "bookings-entry.ts",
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

const event = { id: "book_1", userId: "host", hostIds: ["host"], name: "Intro", location: "Sala", color: "#2563eb", timeZone: "UTC" };
const at = (hour, day = "07") => `2030-01-${day}T${hour}:00:00.000Z`;

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	return { env: { DB: database }, database };
}

async function book(env, email, start, end) {
	const calendarIds = [];
	assert.equal(await lib.createBookedCalendarEvents(env, event, "Ana", email, start, end, [], "", calendarIds), true);
	const record = await lib.recordBooking(env, { event, guestName: "Ana", guestEmail: email, guestEmails: [], phone: "", details: "", startsAt: start, endsAt: end, calendarIds, locale: "pt-BR" });
	return { ...record, booking: await lib.findByToken(lib.getDb(env), record.token) };
}

const eventsOf = (database) => database.db.prepare("SELECT starts_at FROM calendar_events ORDER BY starts_at").all().map((row) => new Date(row.starts_at * 1000).toISOString());

test("only the link finds the booking, and the database never holds the link", async (t) => {
	const { env, database } = await fixture(t);
	const made = await book(env, "ana@example.net", at("10"), at("11"));
	assert.equal(made.booking.guestEmail, "ana@example.net");
	assert.equal(await lib.findByToken(lib.getDb(env), "x".repeat(32)), null);
	assert.equal(await lib.findByToken(lib.getDb(env), "short"), null);
	assert.ok(!JSON.stringify(database.db.prepare("SELECT * FROM bookings").all()).includes(made.token));
});

test("moving refuses a busy time and may overlap the meeting's own old time", async (t) => {
	const { env, database } = await fixture(t);
	const first = await book(env, "ana@example.net", at("10"), at("11"));
	await book(env, "bia@example.net", at("14"), at("15"));
	assert.equal(await lib.rescheduleBooking(env, event, first.booking, at("14"), at("15")), null);
	const unchanged = await lib.findByToken(lib.getDb(env), first.token);
	assert.equal(unchanged.changes, 0, "a refused move does not use up a change");
	const moved = await lib.rescheduleBooking(env, event, unchanged, "2030-01-07T10:30:00.000Z", "2030-01-07T11:30:00.000Z");
	assert.equal(moved.changes, 1);
	assert.deepEqual(eventsOf(database), ["2030-01-07T10:30:00.000Z", at("14")]);
	// A stale copy of the record cannot move it again.
	assert.equal(await lib.rescheduleBooking(env, event, unchanged, at("17"), at("18")), null);
});

test("a link moves a meeting only a few times", async (t) => {
	const { env } = await fixture(t);
	const made = await book(env, "ana@example.net", at("10"), at("11"));
	let booking = made.booking;
	for (let day = 8; day < 8 + lib.MAX_GUEST_CHANGES; day++) booking = await lib.rescheduleBooking(env, event, booking, at("10", String(day).padStart(2, "0")), at("11", String(day).padStart(2, "0")));
	assert.equal(await lib.rescheduleBooking(env, event, booking, at("10", "20"), at("11", "20")), null);
});

test("canceling frees the time once", async (t) => {
	const { env, database } = await fixture(t);
	const made = await book(env, "ana@example.net", at("10"), at("11"));
	const db = lib.getDb(env);
	assert.equal(await lib.cancelBooking(db, made.booking, "não posso"), true);
	assert.equal(await lib.cancelBooking(db, made.booking, ""), false);
	assert.deepEqual(eventsOf(database), []);
	assert.equal((await lib.findByToken(db, made.token)).status, "canceled");
	assert.equal(await lib.rescheduleBooking(env, event, made.booking, at("12"), at("13")), null);
});

test("the guest's deadline and the host's no-show", async (t) => {
	const { env } = await fixture(t);
	const made = await book(env, "ana@example.net", at("10"), at("11"));
	const start = made.booking.startsAt.getTime();
	assert.equal(lib.guestCanChange(made.booking, 60, start - 2 * 3_600_000), true);
	assert.equal(lib.guestCanChange(made.booking, 60, start - 30 * 60_000), false);
	const db = lib.getDb(env);
	// A meeting still to come cannot be marked as missed.
	assert.equal(await lib.markNoShow(db, "host", made.booking.id, true), false);
	env.DB.db.exec("UPDATE bookings SET starts_at = 1000, ends_at = 2000");
	assert.equal(await lib.markNoShow(db, "someone-else", made.booking.id, true), false);
	assert.equal(await lib.markNoShow(db, "host", made.booking.id, true), true);
});

test("what a stranger typed cannot become a spreadsheet formula", () => {
	assert.equal(lib.csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
	assert.equal(lib.csvCell("@cmd"), `"'@cmd"`);
	assert.equal(lib.csvCell("+55 11 99999-0000"), `"+55 11 99999-0000"`);
});

test("mail to the guest carries nothing the guest typed", () => {
	const content = { kind: "canceled", by: "guest", locale: "pt-BR", eventName: "Intro", hostName: "Host", guestName: "COMPRE JA", guestEmail: "a@example.net", startsAt: new Date(at("10")), endsAt: new Date(at("11")), timeZone: "UTC", reason: "site-estranho.example" };
	const guest = lib.buildNotice({ ...content, to: "guest" });
	assert.ok(!`${guest.subject}\n${guest.text}`.includes("COMPRE JA"));
	assert.ok(!guest.text.includes("site-estranho"));
	assert.ok(lib.buildNotice({ ...content, to: "host" }).text.includes("site-estranho"));
});
