import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-google-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export * from "./src/lib/booking/google.ts";
			export { syncBookingToGoogle, syncNewBooking } from "./src/lib/booking/google-sync.ts";
			export * from "./src/lib/booking/external.ts";
			export { recordBooking } from "./src/lib/booking/bookings.ts";
			export { saveOptions } from "./src/lib/booking/options.ts";
			export { readOptions } from "./src/lib/booking/options-utils.ts";
			export { getDb } from "./src/db/index.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-google-entry.ts",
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

const CLIENT = "123-abc.apps.googleusercontent.com";
const SECRET = "client-secret-value-xyz";
const REDIRECT = "https://mail.example.com/api/booking/google/callback";
const MEET = "https://meet.google.com/abc-defg-hij";
const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => `${day}T${time}:00.000Z`;
const seconds = (time) => Date.parse(at(time)) / 1000;
const code = (expected) => (error) => error.code === expected;

/** A stand-in for Google that records what it was asked. */
function google({ busy = [], scope = lib.GOOGLE_SCOPES.join(" "), grantError = "", status = {} } = {}) {
	const calls = [];
	const json = (body, state = 200) => new Response(JSON.stringify(body), { status: state });
	return {
		calls,
		fetch: async (url, init) => {
			const method = init.method;
			calls.push({ url, method, body: String(init.body ?? "") });
			if (url.endsWith("/token")) return grantError ? json({ error: grantError }, 400) : json({ access_token: "access", refresh_token: "refresh-token-secret", scope });
			if (url.endsWith("/revoke")) return json({});
			if (url.endsWith("/freeBusy")) return json({ calendars: { primary: { busy: busy.map(([start, end]) => ({ start: at(start), end: at(end) })) } } });
			if (status[method]) return json({}, status[method]);
			return json(method === "POST" ? { hangoutLink: MEET } : {});
		},
	};
}

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	const env = { DB: database, CONFIG_ENCRYPTION_KEY: "test-key" };
	assert.equal(await lib.saveGoogleApp(env, "host", CLIENT, SECRET), true);
	return { env, database };
}

const connect = (env, net = google()) => lib.saveGoogleCalendar(env, "host", "refresh-token-secret", "UTC", net);

const event = { id: "book_1", userId: "host", name: "Intro", location: "", timeZone: "UTC" };
async function book(env, start = "10:00", end = "11:00") {
	const record = await lib.recordBooking(env, { event, guestName: "Ana", guestEmail: "ana@example.com", guestEmails: [], phone: "", details: "", startsAt: at(start), endsAt: at(end), calendarIds: [], locale: "pt-BR" });
	assert.ok(record);
	return record.id;
}
const bookingRow = (database, id) => database.db.prepare("SELECT * FROM bookings WHERE id = ?").get(id);

test("the app keys and the token are sealed, and bad keys are refused", async (t) => {
	const { env, database } = await fixture(t);
	assert.equal(await lib.saveGoogleApp(env, "host", "not-a-client", SECRET), false);
	assert.equal(await lib.saveGoogleApp(env, "host", CLIENT, "short"), false);
	await connect(env);
	const stored = JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all());
	assert.ok(!stored.includes(SECRET) && !stored.includes("refresh-token-secret"));
	assert.ok(!JSON.stringify(await lib.listExternalCalendars(env, "host")).includes("refresh-token-secret"));
	assert.equal(await lib.getGoogleClientId(env), CLIENT);
});

test("consent is tied to one person, once, for a few minutes, and needs both permissions", async (t) => {
	const { env } = await fixture(t);
	const begin = async () => new URL(await lib.startGoogleConnect(env, "host", REDIRECT, "America/Sao_Paulo"));
	const url = await begin();
	assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
	assert.deepEqual([url.searchParams.get("access_type"), url.searchParams.get("prompt"), url.searchParams.get("redirect_uri")], ["offline", "consent", REDIRECT]);
	assert.ok(!url.toString().includes(SECRET));
	const state = url.searchParams.get("state");
	const finish = (userId, value, net = google(), now) => lib.finishGoogleConnect(env, userId, { code: "c", state: value, redirect: REDIRECT }, net, now);
	await assert.rejects(finish("someone", state), code("expired"));
	await assert.rejects(finish("host", "forged"), code("expired"));
	await assert.rejects(finish("host", state, google(), Date.now() + 11 * 60_000), code("expired"));
	assert.deepEqual(await finish("host", state), { refreshToken: "refresh-token-secret", zone: "America/Sao_Paulo" });
	await assert.rejects(finish("host", state), code("expired"), "used once");
	await assert.rejects(finish("host", (await begin()).searchParams.get("state"), google({ scope: lib.GOOGLE_SCOPES[0] })), code("permission"));
});

test("Google busy times block, except the copies of the app's own bookings", async (t) => {
	const { env } = await fixture(t);
	await book(env, "10:00", "11:00");
	await connect(env, google({ busy: [["10:00", "11:00"], ["10:45", "11:30"], ["14:00", "15:00"]] }));
	assert.deepEqual((await lib.getExternalBusy(env, ["host"])).busy, [[seconds("11:00"), seconds("11:30")], [seconds("14:00"), seconds("15:00")]]);
});

test("a booking is written with a Meet link, moved and removed under the same id", async (t) => {
	const { env, database } = await fixture(t);
	await connect(env);
	await lib.saveOptions(lib.getDb(env), event.id, "host", lib.readOptions({ meet: true }));
	const id = await book(env);
	const net = google();
	assert.equal(await lib.syncNewBooking(env, id, net), MEET);
	assert.equal(bookingRow(database, id).location, MEET);
	const made = net.calls.find((call) => call.url.includes("/events?"));
	const body = JSON.parse(made.body);
	assert.match(body.id, /^[a-v0-9]{40}$/);
	assert.ok(made.url.includes("sendUpdates=none") && made.url.includes("conferenceDataVersion=1"));
	assert.equal(body.conferenceData.createRequest.conferenceSolutionKey.type, "hangoutsMeet");
	assert.equal(body.attendees, undefined);

	const booking = { id, userId: "host", eventId: event.id, eventName: "Intro", guestName: "Ana", timeZone: "UTC", startsAt: new Date(at("13:00")), endsAt: new Date(at("14:00")), location: MEET };
	const moved = google();
	await lib.syncBookingToGoogle(env, booking, "move", moved);
	const patch = moved.calls.find((call) => call.method === "PATCH");
	assert.ok(patch.url.includes(body.id));
	assert.equal(JSON.parse(patch.body).start.dateTime, at("13:00"));

	const removed = google({ status: { DELETE: 410 } });
	await lib.syncBookingToGoogle(env, booking, "remove", removed);
	assert.ok(removed.calls.some((call) => call.method === "DELETE" && call.url.includes(body.id)));
});

test("no Meet for group times, and nothing is asked of Google without a connection", async (t) => {
	const { env } = await fixture(t);
	const id = await book(env);
	const idle = google();
	assert.equal(await lib.syncNewBooking(env, id, idle), null);
	assert.deepEqual(idle.calls, []);
	await connect(env);
	await lib.saveOptions(lib.getDb(env), event.id, "host", lib.readOptions({ meet: true, seats: 5 }));
	const net = google();
	assert.equal(await lib.syncNewBooking(env, id, net), null);
	assert.equal(JSON.parse(net.calls.find((call) => call.url.includes("/events?")).body).conferenceData, undefined);
});

test("a refused token never breaks a booking and asks to connect again; removing tells Google", async (t) => {
	const { env, database } = await fixture(t);
	await connect(env);
	const id = await book(env);
	t.mock.method(console, "error", () => {});
	assert.equal(await lib.syncNewBooking(env, id, google({ grantError: "invalid_grant" })), null);
	assert.equal(bookingRow(database, id).status, "confirmed");
	const view = await lib.updateExternalCalendar(env, "host", "google", { refresh: true }, google({ grantError: "invalid_grant" }));
	assert.deepEqual([view.kind, view.error], ["google", "reconnect"]);
	const net = google();
	assert.equal(await lib.removeExternalCalendar(env, "host", "google", net), true);
	assert.ok(net.calls.some((call) => call.url.endsWith("/revoke")));
	assert.deepEqual(await lib.listExternalCalendars(env, "host"), []);
});
