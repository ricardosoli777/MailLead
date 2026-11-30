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
			export { clientAtLimit, createBookedCalendarEvents } from "./src/lib/booking/create.ts";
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
const { SqliteDatabase, applyMigrations, clientAtLimit, createBookedCalendarEvents } = await import(pathToFileURL(join(directory, "entry.mjs")).href);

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

test("trigger-inclusive D1 metadata does not turn a successful insert into a rejected reservation", async(t)=>{
	const env=await fixture(t,"needs-action");
	const prepare=env.DB.prepare.bind(env.DB);
	const wrap=statement=>new Proxy(statement,{get(target,key){
		if(key==='bind')return(...args)=>wrap(target.bind(...args));
		if(key==='run')return async(...args)=>{const result=await target.run(...args);return {...result,meta:{...result.meta,changes:result.meta.changes*2}};};
		const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
	}});
	env.DB.prepare=sql=>wrap(prepare(sql));
	const ids=[];
	assert.equal(await createBookedCalendarEvents(env,bookingEvent,'Guest','guest@example.net',START,END,[],"",ids),true);
	assert.equal(ids.length,1);
	assert.ok(env.DB.db.prepare('SELECT 1 FROM calendar_events WHERE id=?').get(ids[0]));
	assert.equal(await createBookedCalendarEvents(env,bookingEvent,'Other','other@example.net',START,END),false);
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

const withRules = (env, values) => env.DB.db.prepare("INSERT INTO booking_rules (key, user_id, value, updated_at) VALUES ('event:book_1', 'host', ?, 1)").run(JSON.stringify(values));
const book = (env, email, day, hour) => createBookedCalendarEvents(env, { ...bookingEvent, id: "book_1" }, "Guest", email, `2030-${day}T${hour}:00:00.000Z`, `2030-${day}T${hour}:30:00.000Z`);

test("weekly and monthly limits count their own period, weeks starting on Monday", async (t) => {
	const env = await fixture(t, null);
	withRules(env, { weeklyLimit: 1, monthlyLimit: 2 });
	assert.equal(await book(env, "a@example.net", "02-04", "10"), true);
	assert.equal(await book(env, "b@example.net", "02-10", "10"), false, "Sunday of the same week");
	assert.equal(await book(env, "b@example.net", "02-11", "10"), true);
	assert.equal(await book(env, "c@example.net", "02-20", "10"), false, "the month is full");
	assert.equal(await book(env, "c@example.net", "03-04", "10"), true);
});

test("one e-mail only holds as many meetings as allowed", async (t) => {
	const env = await fixture(t, null);
	withRules(env, { clientLimit: 1 });
	const event = { ...bookingEvent, id: "book_1" };
	assert.equal(await clientAtLimit(env, event, "a_b@example.net"), false);
	assert.equal(await book(env, "a_b@example.net", "02-04", "10"), true);
	assert.equal(await clientAtLimit(env, event, "a_b@example.net"), true);
	assert.equal(await book(env, "a_b@example.net", "02-05", "10"), false);
	// The underscore is a letter here, not a wildcard.
	assert.equal(await clientAtLimit(env, event, "axb@example.net"), false);
	assert.equal(await book(env, "axb@example.net", "02-05", "10"), true);
});
