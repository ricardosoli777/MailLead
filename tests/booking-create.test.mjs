import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-create-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-create-entry.ts",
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
const { SqliteDatabase, applyMigrations, createBookedCalendarEvents } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const START = "2030-01-07T10:00:00.000Z";
const END = "2030-01-07T11:00:00.000Z";
const bookingEvent = { hostIds: ["host"], name: "Intro", location: "", color: "#2563eb", timeZone: "UTC" };

async function fixture(t, responseStatus) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	database.db
		.prepare("INSERT INTO calendar_events (id, user_id, title, starts_at, ends_at, response_status, created_at, updated_at) VALUES ('busy', 'host', 'Busy', ?, ?, ?, 1, 1)")
		.run(Date.parse(START) / 1000, Date.parse(END) / 1000, responseStatus);
	return { DB: database };
}

test("an unanswered invitation does not block a booking, matching the slot list", async (t) => {
	const env = await fixture(t, "needs-action");
	assert.equal(await createBookedCalendarEvents(env, bookingEvent, "Guest", "guest@example.net", START, END), true);
});

test("an accepted or own event still blocks the slot", async (t) => {
	for (const status of [null, "accepted"]) {
		const env = await fixture(t, status);
		assert.equal(await createBookedCalendarEvents(env, bookingEvent, "Guest", "guest@example.net", START, END), false, String(status));
	}
});

test("the daily limit is part of the booking statement itself", async (t) => {
	const env = await fixture(t, null);
	env.DB.db.prepare("INSERT INTO booking_rules (key, user_id, value, updated_at) VALUES ('event:book_1', 'host', ?, 1)").run(JSON.stringify({ dailyLimit: 1 }));
	const limited = { ...bookingEvent, id: "book_1", name: "100%_Intro!" };
	const at = (hour, day = 7) => `2030-01-0${day}T${hour}:00:00.000Z`;
	assert.equal(await createBookedCalendarEvents(env, limited, "Ana", "ana@example.net", at("12"), at("13")), true);
	// The time is free, but the day is full.
	assert.equal(await createBookedCalendarEvents(env, limited, "Bia", "bia@example.net", at("15"), at("16")), false);
	assert.equal(await createBookedCalendarEvents(env, limited, "Bia", "bia@example.net", at("15", 8), at("16", 8)), true);
	// Another type's meetings are not counted.
	assert.equal(await createBookedCalendarEvents(env, { ...limited, name: "Outro" }, "Cai", "cai@example.net", at("17"), at("18")), true);
});
