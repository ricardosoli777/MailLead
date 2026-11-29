import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-guards-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export { bookings } from "./src/db/schema/index.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
			export { approveBooking, declineBookings, findByToken, recordBooking } from "./src/lib/booking/bookings.ts";
			export { checkCode, joinWaitlist, listWaitlist, removeWaitlist } from "./src/lib/booking/guards.ts";
			export * from "./src/lib/booking/guards-utils.ts";
			export { writeValue } from "./src/lib/booking/rules.ts";
			export { eq } from "drizzle-orm";
		`,
		resolveDir: root,
		sourcefile: "guards-entry.ts",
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

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	return { env: { DB: database }, database, db: lib.getDb({ DB: database }) };
}

test("blocks read e-mails, domains and phones, and match them", () => {
	const blocks = lib.readBlocks("Spam@Example.com\n@bad.example\nevil.example\n+55 (11) 99999-0000\nlixo");
	assert.deepEqual(blocks, ["spam@example.com", "@bad.example", "@evil.example", "+5511999990000"]);
	assert.equal(lib.isBlocked(blocks, "spam@example.com"), true);
	assert.equal(lib.isBlocked(blocks, "other@example.com"), false);
	assert.equal(lib.isBlocked(blocks, "a@mail.bad.example"), true);
	assert.equal(lib.isBlocked(blocks, "a@notbad.example"), false);
	assert.equal(lib.isBlocked(blocks, "a@ok.example", "11 99999-0000"), true);
	assert.equal(lib.isBlocked(blocks, "a@ok.example", "99"), false);
});

test("a code is resent only after a pause and a few times a day", () => {
	const now = Date.parse("2030-01-01T12:00:00Z");
	assert.equal(lib.mayResend(null, now), true);
	const stored = { hash: "", expires: 0, tries: 0, sentAt: now - 30_000, day: "2030-01-01", sent: 1 };
	assert.equal(lib.mayResend(stored, now), false);
	assert.equal(lib.mayResend({ ...stored, sentAt: now - 120_000 }, now), true);
	assert.equal(lib.mayResend({ ...stored, sentAt: now - 120_000, sent: lib.CODES_PER_EMAIL_DAY }, now), false);
	assert.match(lib.newCode(), /^\d{6}$/);
});

test("a wrong code counts, and after the last try even the right one fails", async (t) => {
	const { db } = await fixture(t);
	const sha = async (value) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map((b) => b.toString(16).padStart(2, "0")).join("");
	const key = `code:${await sha("book_1|ana@example.net")}`;
	await lib.writeValue(db, key, "host", { hash: await sha(`${key}|123456`), expires: Date.now() + 60_000, tries: 0, sentAt: Date.now(), day: "x", sent: 1 });
	assert.equal(await lib.checkCode(db, "book_1", "ana@example.net", "123456"), true);
	for (let index = 0; index < lib.CODE_TRIES; index++) assert.equal(await lib.checkCode(db, "book_1", "ana@example.net", "000000"), false);
	assert.equal(await lib.checkCode(db, "book_1", "ana@example.net", "123456"), false);
	assert.equal(await lib.checkCode(db, "book_1", "bia@example.net", "123456"), false);
});

test("a request waits, then is approved once with a new link, or declined and freed", async (t) => {
	const { env, database, db } = await fixture(t);
	const event = { id: "book_1", userId: "host", hostIds: ["host"], name: "Intro", location: "", color: "#2563eb", timeZone: "UTC" };
	const make = async (hour) => {
		const calendarIds = [];
		await lib.createBookedCalendarEvents(env, event, "Ana", "ana@example.net", `2030-01-07T${hour}:00:00.000Z`, `2030-01-07T${hour}:30:00.000Z`, [], "", calendarIds);
		return lib.recordBooking(env, { event, guestName: "Ana", guestEmail: "ana@example.net", guestEmails: [], phone: "", details: "", startsAt: `2030-01-07T${hour}:00:00.000Z`, endsAt: `2030-01-07T${hour}:30:00.000Z`, calendarIds, locale: "pt-BR", pending: true });
	};
	const first = await make("10");
	assert.equal((await lib.findByToken(db, first.token)).status, "pending");
	assert.equal(await lib.approveBooking(db, "someone-else", first.id), null);
	const approved = await lib.approveBooking(db, "host", first.id);
	assert.equal(approved.booking.status, "confirmed");
	assert.equal(await lib.findByToken(db, first.token), null, "the old link no longer works");
	assert.equal((await lib.findByToken(db, approved.token)).id, first.id);
	assert.equal(await lib.approveBooking(db, "host", first.id), null);
	const second = await make("12");
	const declined = await lib.declineBookings(db, lib.eq(lib.bookings.id, second.id), "lotado");
	assert.equal(declined.length, 1);
	assert.equal(database.db.prepare("SELECT count(*) AS n FROM calendar_events").get().n, 1);
	assert.equal((await lib.declineBookings(db, lib.eq(lib.bookings.id, first.id), "")).length, 0, "a confirmed booking is not declined");
});

test("the waitlist keeps one entry per address and belongs to the owner", async (t) => {
	const { db } = await fixture(t);
	const event = { id: "book_1", userId: "host" };
	assert.equal(await lib.joinWaitlist(db, event, "Ana", "ana@example.net"), "joined");
	assert.equal(await lib.joinWaitlist(db, event, "Ana B", "ana@example.net"), "joined");
	const [entry] = await lib.listWaitlist(db, "host");
	assert.equal((await lib.listWaitlist(db, "host")).length, 1);
	assert.equal(entry.name, "Ana B");
	assert.equal(await lib.removeWaitlist(db, "other", entry.key), false);
	assert.equal(await lib.removeWaitlist(db, "host", entry.key), true);
});
