import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-external-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export * from "./src/lib/booking/external-utils.ts";
			export * from "./src/lib/booking/external.ts";
			export * from "./src/lib/booking/caldav.ts";
			export { availableBookingSlots } from "./src/lib/booking/availability.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-external-entry.ts",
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

const ics = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((lines) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const FROM = Date.parse("2030-01-01T00:00:00Z");
const TO = Date.parse("2030-03-01T00:00:00Z");
const read = (text, zone = "UTC") => lib.busyFromIcs(new TextEncoder().encode(text), zone, FROM, TO);
const starts = (text, zone) => read(text, zone).busy.map(([start]) => new Date(start * 1000).toISOString().slice(0, 16));

test("single, all-day and zoned events become busy times; free and canceled ones do not", () => {
	const result = read(ics(
		["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z"],
		["UID:b", "DTSTART;TZID=America/Sao_Paulo:20300108T100000", "DURATION:PT30M"],
		["UID:c", "DTSTART;VALUE=DATE:20300110", "DTEND;VALUE=DATE:20300111"],
		["UID:d", "DTSTART:20300111T100000Z", "DTEND:20300111T110000Z", "TRANSP:TRANSPARENT"],
		["UID:e", "DTSTART:20300112T100000Z", "DTEND:20300112T110000Z", "STATUS:CANCELLED"],
		["UID:f", "DTSTART:20290101T100000Z", "DTEND:20290101T110000Z"],
	), "America/Sao_Paulo");
	assert.deepEqual(result.busy.map((pair) => pair.map((s) => new Date(s * 1000).toISOString().slice(0, 16))), [
		["2030-01-07T10:00", "2030-01-07T11:00"],
		["2030-01-08T13:00", "2030-01-08T13:30"],
		["2030-01-10T03:00", "2030-01-11T03:00"],
	]);
	assert.equal(result.events, 3);
});

test("every two weeks, counts, exceptions and moved occurrences are all respected", () => {
	assert.deepEqual(starts(ics(["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=5", "EXDATE:20300109T100000Z"])),
		["2030-01-07T10:00", "2030-01-21T10:00", "2030-01-23T10:00", "2030-02-04T10:00"]);
	assert.deepEqual(starts(ics(
		["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z", "RRULE:FREQ=WEEKLY;UNTIL=20300121T100000Z"],
		["UID:a", "RECURRENCE-ID:20300114T100000Z", "DTSTART:20300115T150000Z", "DTEND:20300115T160000Z"],
	)), ["2030-01-07T10:00", "2030-01-15T15:00", "2030-01-21T10:00"]);
	assert.deepEqual(starts(ics(
		["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z", "RRULE:FREQ=WEEKLY;COUNT=2"],
		["UID:a", "RECURRENCE-ID:20300114T100000Z", "STATUS:CANCELLED", "DTSTART:20300114T100000Z"],
	)), ["2030-01-07T10:00"]);
});

test("monthly and yearly rules, and a series begun years ago", () => {
	assert.deepEqual(starts(ics(["UID:a", "DTSTART:20300108T100000Z", "DTEND:20300108T110000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU"])), ["2030-01-08T10:00", "2030-02-12T10:00"]);
	assert.deepEqual(starts(ics(["UID:a", "DTSTART:20300131T100000Z", "DTEND:20300131T110000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"])), ["2030-01-31T10:00", "2030-02-28T10:00"]);
	assert.deepEqual(starts(ics(["UID:a", "DTSTART:20200215T100000Z", "DTEND:20200215T110000Z", "RRULE:FREQ=YEARLY"])), ["2030-02-15T10:00"]);
	const daily = starts(ics(["UID:a", "DTSTART:20150101T100000Z", "DTEND:20150101T110000Z", "RRULE:FREQ=DAILY"]));
	assert.equal(daily[0], "2030-01-01T10:00");
	assert.equal(daily.at(-1), "2030-02-28T10:00");
	const odd = read(ics(["UID:a", "DTSTART:20300108T100000Z", "DTEND:20300108T110000Z", "RRULE:FREQ=DAILY;BYHOUR=10,15"]));
	assert.equal(odd.unusual, 1);
});

test("a weekly time keeps its clock hour across a clock change", () => {
	assert.deepEqual(starts(ics(["UID:a", "DTSTART;TZID=Europe/London:20300325T100000", "DTEND;TZID=Europe/London:20300325T110000", "RRULE:FREQ=WEEKLY;COUNT=2"])), []);
	const result = lib.busyFromIcs(new TextEncoder().encode(ics(["UID:a", "DTSTART;TZID=Europe/London:20300325T100000", "DTEND;TZID=Europe/London:20300325T110000", "RRULE:FREQ=WEEKLY;COUNT=2"])), "UTC", Date.parse("2030-03-01T00:00:00Z"), Date.parse("2030-05-01T00:00:00Z"));
	assert.deepEqual(result.busy.map(([s]) => new Date(s * 1000).toISOString().slice(11, 16)), ["10:00", "09:00"]);
});

const LINK = "https://calendar.example.com/secret-abc123/basic.ics";
const net = (body, extra = {}) => ({ resolve: async () => {}, fetch: async () => new Response(body, extra) });
const code = (expected) => (error) => error.code === expected;

test("only public https links are read, and a redirect to elsewhere is checked again", async () => {
	for (const bad of ["http://a.example.com/x.ics", "https://127.0.0.1/x.ics", "https://localhost/x.ics", "https://user:pw@a.example.com/x", "https://a.example.com:8443/x", "file:///etc/passwd"]) assert.equal(lib.readCalendarUrl(bad), null, bad);
	assert.equal(lib.readCalendarUrl("webcal://a.example.com/x.ics"), "https://a.example.com/x.ics");
	const seen = [];
	await assert.rejects(lib.fetchIcs(LINK, { resolve: async () => {}, fetch: async (url) => { seen.push(url); return new Response(null, { status: 302, headers: { Location: "https://169.254.169.254/latest" } }); } }), code("bad_url"));
	assert.deepEqual(seen, [LINK]);
	await assert.rejects(lib.fetchIcs(LINK, { resolve: async () => { throw new Error("private address"); }, fetch: async () => assert.fail("not called") }), code("unreachable"));
	await assert.rejects(lib.fetchIcs(LINK, net("<html>")), code("not_calendar"));
	await assert.rejects(lib.fetchIcs(LINK, net("x".repeat(5 * 1024 * 1024 + 1))), code("too_big"));
	await assert.rejects(lib.fetchIcs(LINK, { resolve: async () => {}, fetch: async () => { throw new Error(`cannot reach ${LINK}`); } }), (error) => !error.message.includes("secret"));
});

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	return { env: { DB: database, CONFIG_ENCRYPTION_KEY: "test-key" }, database };
}

const tomorrow = new Date(Date.now() + 86_400_000);
const day = tomorrow.toISOString().slice(0, 10).replaceAll("-", "");
const calendar = ics(["UID:a", `DTSTART:${day}T100000Z`, `DTEND:${day}T110000Z`]);
const add = (env, extra = {}, body = calendar) => lib.addExternalCalendar(env, "host", { url: LINK, name: "Pessoal", zone: "UTC", onError: "keep", ...extra }, net(body));

const xmlCalendar = (body, status = 200) => `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/calendar/a.ics</d:href><d:propstat><d:prop><c:calendar-data><![CDATA[${body}]]></c:calendar-data></d:prop><d:status>HTTP/1.1 ${status} Result</d:status></d:propstat></d:response></d:multistatus>`;
const caldavInput = { kind: "caldav", url: "https://calendar.example.com/private/", username: "ana@example.com", password: "app-password-secret", name: "CalDAV", zone: "UTC", onError: "pause" };

test("CalDAV REPORT authenticates, seals credentials and blocks busy slots after refresh", async (t) => {
	const { env, database } = await fixture(t);
	const calls = [];
	const network = { resolve: async () => {}, fetch: async (url, init) => { calls.push({ url, ...init }); return new Response(xmlCalendar(calendar), { status: 207 }); } };
	const item = await lib.addExternalCalendar(env, "host", caldavInput, network);
	assert.equal(item.kind, "caldav");
	assert.equal(item.times, 1);
	assert.equal(calls[0].method, "REPORT");
	assert.equal(calls[0].redirect, "manual");
	assert.equal(calls[0].headers.Depth, "1");
	assert.match(calls[0].headers.Authorization, /^Basic /);
	assert.match(calls[0].body, /time-range start="\d{8}T\d{6}Z"/);
	const stored = JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all());
	assert.ok(!stored.includes(caldavInput.password) && !stored.includes(caldavInput.username) && !stored.includes(caldavInput.url));
	assert.ok(!JSON.stringify(await lib.listExternalCalendars(env, "host")).includes(caldavInput.password));
	assert.equal((await lib.getExternalBusy(env, ["host"])).busy.length, 1);
	await lib.updateExternalCalendar(env, "host", item.id, { refresh: true }, network);
	assert.equal(calls.length, 2);
	const failed = await lib.updateExternalCalendar(env, "host", item.id, { refresh: true }, net("denied", { status: 401 }));
	assert.deepEqual([failed.error, failed.times], ["permission", 1]);
	assert.equal(await lib.removeExternalCalendar(env, "other", item.id), false);
	assert.equal(await lib.removeExternalCalendar(env, "host", item.id), true);
});

test("CalDAV refuses partial, hostile and redirected replies instead of advertising free time", async () => {
	const credentials = { url: caldavInput.url, username: "ana", password: "pw" };
	for (const [body, status, expected] of [["", 302, "unreachable"], ["", 401, "permission"], ["<html/>", 207, "not_calendar"], [xmlCalendar(calendar, 403), 207, "not_calendar"], [xmlCalendar("BEGIN:VCALENDAR"), 207, "not_calendar"], ['<!DOCTYPE x [<!ENTITY e SYSTEM "file:///secret">]><x/>', 207, "not_calendar"], ["x".repeat(5 * 1024 * 1024 + 1), 207, "too_big"]]) {
		await assert.rejects(lib.readCaldavBusy(credentials, "UTC", FROM, TO, net(body, { status })), code(expected));
	}
	await assert.rejects(lib.readCaldavBusy({ ...credentials, url: "https://127.0.0.1/" }, "UTC", FROM, TO), code("bad_url"));
	await assert.rejects(lib.readCaldavBusy(credentials, "UTC", FROM, TO, { resolve: async () => { throw new Error("private DNS"); }, fetch: async () => assert.fail("must not transmit credentials") }), code("unreachable"));
	assert.deepEqual(lib.caldavBusy('<d:multistatus xmlns:d="DAV:"/>', "UTC", FROM, TO), { busy: [], events: 0, unusual: 0 });
	assert.equal(lib.caldavBusy(xmlCalendar(ics(["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z", "RRULE:FREQ=WEEKLY;COUNT=3"])), "UTC", FROM, TO).events, 1);
	assert.equal(lib.caldavBusy(xmlCalendar(ics(["UID:a", "DTSTART:20300107T100000Z", "DTEND:20300107T110000Z", "RRULE:FREQ=WEEKLY;COUNT=3"])), "UTC", FROM, TO).busy.length, 3);
});
const event = { id: "book_1", userId: "host", hostIds: ["host"], name: "Intro", durationMinutes: 60, location: "", color: "#2563eb", timeZone: "UTC", weekdays: [0, 1, 2, 3, 4, 5, 6], timeRanges: [{ startTime: "09:00", endTime: "12:00" }] };
const timesTomorrow = async (env) => (await lib.availableBookingSlots(env, event)).filter((slot) => slot.localDate === tomorrow.toISOString().slice(0, 10) && slot.time.endsWith(":00")).map((slot) => slot.time);

test("the link is sealed at rest and never handed back", async (t) => {
	const { env, database } = await fixture(t);
	const made = await add(env);
	assert.ok(!JSON.stringify(made).includes("secret-abc123"));
	assert.ok(!JSON.stringify(await lib.listExternalCalendars(env, "host")).includes("secret-abc123"));
	assert.ok(!JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all()).includes("secret-abc123"));
	await assert.rejects(add(env, {}, "<html>"), code("not_calendar"));
	assert.equal((await lib.listExternalCalendars(env, "host")).length, 1, "a link that does not read is not kept");
	assert.equal(await lib.removeExternalCalendar(env, "someone else", made.id), false);
});

test("busy times outside block the booking times (R10.2)", async (t) => {
	const { env } = await fixture(t);
	const before = await timesTomorrow(env);
	if (!before.includes("10:00")) return t.skip("too close to midnight for the default notice");
	await add(env);
	assert.deepEqual(await timesTomorrow(env), before.filter((time) => time !== "10:00"));
});

test("a link that stops answering keeps the last reading, or closes the times when set to pause", async (t) => {
	const { env } = await fixture(t);
	const made = await add(env);
	const down = { resolve: async () => {}, fetch: async () => new Response("", { status: 500 }) };
	let now = Date.now();
	for (let attempt = 0; attempt < lib.FAILS_BEFORE_ALERT; attempt++) assert.equal(await lib.runExternalCalendars(env, down, now += 16 * 60_000), 1);
	assert.equal(await lib.runExternalCalendars(env, down, now + 60_000), 0, "not before its fifteen minutes");
	const [stale] = await lib.listExternalCalendars(env, "host");
	assert.deepEqual([stale.error, stale.fails, stale.times], ["unreachable", 3, 1]);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
	await lib.updateExternalCalendar(env, "host", made.id, { onError: "pause" });
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	assert.deepEqual(await lib.availableBookingSlots(env, event), []);
	const back = await lib.updateExternalCalendar(env, "host", made.id, { refresh: true }, net(calendar));
	assert.deepEqual([back.error, back.fails], ["", 0]);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
});
