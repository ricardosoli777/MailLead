import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "maillead-providers-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export * from "./src/lib/booking/provider-oauth.ts";
export * from "./src/lib/booking/provider-sync.ts";
export * from "./src/lib/booking/microsoft.ts";
export { syncBookingToCalendars } from "./src/lib/booking/sync.ts";
export * from "./src/lib/booking/external.ts";
export { recordBooking } from "./src/lib/booking/bookings.ts";
export { saveOptions } from "./src/lib/booking/options.ts";
export { readOptions } from "./src/lib/booking/options-utils.ts";
export { getDb } from "./src/db/index.ts";
export * as providerRoute from "./src/app/api/booking/providers/[provider]/route.ts";
export { setTestEnv } from "@/lib/cloudflare";
`, resolveDir: root, sourcefile: "booking-providers-entry.ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent", plugins: [{ name: "provider-session-fixture", setup(builder) {
	builder.onResolve({ filter: /^(@\/lib\/cloudflare|@\/lib\/auth\/cookies|next\/server)$/ }, (args) => ({ path: args.path, namespace: "provider-fixture" }));
	builder.onLoad({ filter: /.*/, namespace: "provider-fixture" }, ({ path }) => ({ contents: path === "@/lib/cloudflare" ? "let env; export function setTestEnv(value) { env = value; } export function getEnv() { return env; }" : path === "@/lib/auth/cookies" ? "export async function getCurrentUser(env) { return env.testUser ?? null; }" : "export const NextResponse = { json: (value, init) => Response.json(value, init), redirect: (url) => Response.redirect(url) };", loader: "js" }));
} }] });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const code = (expected) => (failure) => failure.code === expected;
const redirect = (provider) => `https://mail.example.com/api/booking/providers/${provider}/callback`;
const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => `${day}T${time}:00.000Z`;

function network({ expires = 3600, scope, next = "", error = "", failCreate = false, loseCreate = false } = {}) {
	const calls = [];
	return { calls, fetch: async (url, init) => {
		calls.push({ url, ...init });
		if (url.endsWith("/token")) return error ? json({ error }, 400) : json({ access_token: "access-secret", refresh_token: "refresh-secret", expires_in: expires, scope: scope ?? (url.includes("zoom.us") ? lib.PROVIDER_SCOPES.zoom.join(" ") : "Calendars.ReadWrite") });
		if (url.includes("calendarView")) return json({ value: [{ start: { dateTime: at("10:00").replace("Z", ""), timeZone: "UTC" }, end: { dateTime: at("11:00").replace("Z", ""), timeZone: "UTC" }, showAs: "busy" }], ...(next ? { "@odata.nextLink": next } : {}) });
		if (init.method === "POST") {
			if (loseCreate) throw new Error("network timeout");
			if (failCreate) return json({}, 400);
			return url.includes("zoom.us") ? json({ id: 123456789, join_url: "https://zoom.us/j/123456789?pwd=guest-only", start_url: "host-secret-never-store" }) : json({ id: "graph-event-1", onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/example" } });
		}
		return new Response(null, { status: 204 });
	} };
}

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	const env = { DB: database, CONFIG_ENCRYPTION_KEY: "test-key" };
	for (const provider of ["microsoft", "zoom"]) assert.equal(await lib.saveProviderApp(env, "host", provider, { clientId: "client-12345", clientSecret: "client-secret-123456", tenant: "common" }), true);
	return { env, database };
}
async function connect(env, provider, net = network(), now = Date.now()) {
	const begin = new URL(await lib.startProviderConnect(env, provider, "host", redirect(provider), "UTC", now));
	await lib.finishProviderConnect(env, provider, "host", { state: begin.searchParams.get("state"), code: "code", redirect: redirect(provider) }, net, now);
	return net;
}
async function book(env, video) {
	await lib.saveOptions(lib.getDb(env), "event-1", "host", lib.readOptions({ video }));
	const row = await lib.recordBooking(env, { event: { id: "event-1", userId: "host", name: "Intro", location: "", timeZone: "UTC" }, guestName: "Ana", guestEmail: "ana@example.com", guestEmails: [], phone: "", details: "", startsAt: at("12:00"), endsAt: at("13:00"), calendarIds: [], locale: "pt-BR" });
	return { id: row.id, eventId: "event-1", userId: "host", eventName: "Intro", guestName: "Ana", guestEmail: "ana@example.com", details: "", location: "", timeZone: "UTC", startsAt: new Date(at("12:00")), endsAt: new Date(at("13:00")) };
}

test("provider OAuth is user-bound, single-use, short-lived, encrypted and uses Microsoft PKCE", async (t) => {
	const { env, database } = await fixture(t);
	const begin = new URL(await lib.startProviderConnect(env, "microsoft", "host", redirect("microsoft"), "UTC"));
	assert.equal(begin.origin, "https://login.microsoftonline.com");
	assert.equal(begin.searchParams.get("code_challenge_method"), "S256");
	assert.ok(!begin.toString().includes("client-secret"));
	const input = { state: begin.searchParams.get("state"), code: "code", redirect: redirect("microsoft") };
	await assert.rejects(lib.finishProviderConnect(env, "microsoft", "other", input, network()), code("expired"));
	await assert.rejects(lib.finishProviderConnect(env, "microsoft", "host", { ...input, state: "forged" }, network()), code("expired"));
	await assert.rejects(lib.finishProviderConnect(env, "microsoft", "host", input, network(), Date.now() + 601_000), code("expired"));
	const net = network();
	const results = await Promise.allSettled([lib.finishProviderConnect(env, "microsoft", "host", input, net), lib.finishProviderConnect(env, "microsoft", "host", input, net)]);
	assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
	assert.equal(net.calls.length, 1);
	assert.ok(new URLSearchParams(net.calls[0].body).get("code_verifier"));
	const stored = JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all());
	for (const secret of ["client-secret-123456", "access-secret", "refresh-secret"]) assert.ok(!stored.includes(secret));
	assert.equal(await lib.hasProviderConnection(env, "microsoft", "host"), true);
	await lib.disconnectProvider(env, "microsoft", "other");
	assert.equal(await lib.hasProviderConnection(env, "microsoft", "host"), true);
});

test("a rotating refresh token is claimed once, updated encrypted, and rejected access is surfaced", async (t) => {
	const { env } = await fixture(t);
	const now = Date.now();
	await connect(env, "zoom", network({ expires: 0 }), now);
	const net = network();
	const results = await Promise.allSettled([lib.providerAccessToken(env, "zoom", "host", net, now + 1000), lib.providerAccessToken(env, "zoom", "host", net, now + 1000)]);
	assert.ok(results.some((result) => result.status === "fulfilled"));
	assert.equal(net.calls.length, 1);
	assert.match(net.calls[0].headers.Authorization, /^Basic /);
	assert.equal(await lib.providerAccessToken(env, "zoom", "host", net, now + 2000), "access-secret");
	assert.equal(net.calls.length, 1, "cached access token");
	await assert.rejects(lib.providerAccessToken(env, "zoom", "host", network({ error: "invalid_grant" }), now + 4_000_000), code("reconnect"));
	await lib.disconnectProvider(env, "zoom", "host");
	await assert.rejects(lib.providerAccessToken(env, "zoom", "host", net), code("reconnect"));
});

test("Microsoft busy events block availability; hostile or looping pagination is refused", async (t) => {
	const { env } = await fixture(t);
	await connect(env, "microsoft");
	const from = Date.parse(at("00:00")), to = from + 86_400_000;
	assert.deepEqual(await lib.readMicrosoftBusy(env, "host", from, to, network()), [[Date.parse(at("10:00")) / 1000, Date.parse(at("11:00")) / 1000]]);
	const hostile = network({ next: "https://attacker.example.com/collect" });
	await assert.rejects(lib.readMicrosoftBusy(env, "host", from, to, hostile), code("unreachable"));
	assert.equal(hostile.calls.length, 1, "bearer never sent to pagination's other host");
	await assert.rejects(lib.readMicrosoftBusy(env, "host", from, to, network({ next: "https://graph.microsoft.com/v1.0/me/calendarView?loop=yes" })), code("unreachable"));
	await lib.saveMicrosoftCalendar(env, "host", "UTC", network());
	assert.equal((await lib.getExternalBusy(env, ["host"])).busy.length, 1);
	assert.equal((await lib.listExternalCalendars(env, "host"))[0].kind, "microsoft");
	await lib.removeExternalCalendar(env, "host", "microsoft");
	assert.equal(await lib.hasProviderConnection(env, "microsoft", "host"), false);
});

for (const [provider, video, expectedLink] of [["microsoft", "teams", "https://teams.microsoft.com/l/meetup-join/example"], ["zoom", "zoom", "https://zoom.us/j/123456789?pwd=guest-only"]]) {
	test(`${provider}: one room per booking, guest-only link saved, reschedule and cancellation use the stored id`, async (t) => {
		const { env, database } = await fixture(t);
		await connect(env, provider);
		const booking = await book(env, video);
		const net = network();
		assert.equal(await lib.syncBookingProvider(env, provider, booking, "create", net), expectedLink);
		assert.equal(await lib.syncBookingProvider(env, provider, booking, "create", net), expectedLink);
		assert.equal(net.calls.filter((call) => call.method === "POST").length, 1);
		const body = JSON.parse(net.calls[0].body);
		assert.equal(body.attendees, undefined, "MailLead sends its own mail");
		if (provider === "zoom") assert.equal(body.settings.use_pmi, false);
		else { assert.equal(body.transactionId, booking.id); assert.equal(body.onlineMeetingProvider, "teamsForBusiness"); }
		assert.ok(!JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all()).includes("host-secret-never-store"));
		assert.equal(database.db.prepare("SELECT location FROM bookings WHERE id = ?").get(booking.id).location, expectedLink);
		await lib.syncBookingProvider(env, provider, { ...booking, startsAt: new Date(at("14:00")), endsAt: new Date(at("15:00")) }, "move", net);
		assert.ok(net.calls.some((call) => call.method === "PATCH"));
		await lib.syncBookingProvider(env, provider, booking, "remove", net);
		assert.ok(net.calls.some((call) => call.method === "DELETE"));
	});
}

test("Zoom does not duplicate a creation whose network outcome is unknown", async (t) => {
	const { env } = await fixture(t);
	await connect(env, "zoom");
	const booking = await book(env, "zoom");
	t.mock.method(console, "error", () => {});
	const net = network({ loseCreate: true });
	assert.equal(await lib.syncBookingProvider(env, "zoom", booking, "create", net), null);
	assert.equal(await lib.syncBookingProvider(env, "zoom", booking, "create", net), null);
	assert.equal(net.calls.length, 1);
});

test("provider options are mutually exclusive, and Zoom is not called for group bookings", async (t) => {
	assert.equal(lib.readOptions({ meet: true, video: "zoom" }).meet, false);
	const { env } = await fixture(t);
	await connect(env, "zoom");
	const booking = await book(env, "zoom");
	await lib.saveOptions(lib.getDb(env), "event-1", "host", lib.readOptions({ video: "zoom", seats: 5 }));
	const net = network();
	assert.equal(await lib.syncBookingProvider(env, "zoom", booking, "create", net), null);
	assert.equal(net.calls.length, 0);
});

test("incomplete OAuth consent is refused for either provider", async (t) => {
	const { env } = await fixture(t);
	for (const provider of ["microsoft", "zoom"]) await assert.rejects(connect(env, provider, network({ scope: "unrelated" })), code("permission"));
});

test("reservation integration entry point reaches Zoom and Outlook without Google", async (t) => {
	const { env } = await fixture(t);
	await connect(env, "zoom");
	await connect(env, "microsoft");
	const booking = await book(env, "zoom");
	const net = network();
	assert.equal(await lib.syncBookingToCalendars(env, booking, "create", net), "https://zoom.us/j/123456789?pwd=guest-only");
	assert.equal(net.calls.filter((call) => call.method === "POST").length, 2);
	const outlook = net.calls.find((call) => call.url.endsWith("/me/events"));
	assert.equal(JSON.parse(outlook.body).location.displayName, "https://zoom.us/j/123456789?pwd=guest-only");
});

test("provider endpoints reject anonymous users, cross-origin writes and non-primary credential changes", async (t) => {
	const { env, database } = await fixture(t);
	lib.setTestEnv(env);
	const route = { params: Promise.resolve({ provider: "microsoft" }) };
	const request = (method, origin = "https://mail.example.com") => new Request("https://mail.example.com/api/booking/providers/microsoft", { method, headers: { Origin: origin, "Content-Type": "application/json" }, ...(method === "PUT" ? { body: JSON.stringify({ clientId: "other-client", clientSecret: "new-secret-value" }) } : {}) });
	assert.equal((await lib.providerRoute.GET(request("GET"), route)).status, 401);
	env.testUser = { id: "host", isPrimaryAdmin: false, calendarEnabled: true };
	const ordinary = await (await lib.providerRoute.GET(request("GET"), route)).json();
	assert.equal(ordinary.admin, undefined);
	assert.equal((await lib.providerRoute.PUT(request("PUT"), route)).status, 403);
	env.testUser.isPrimaryAdmin = true;
	assert.equal((await lib.providerRoute.PUT(request("PUT", "https://attacker.example.com"), route)).status, 403);
	assert.equal((await lib.providerRoute.PUT(request("PUT"), route)).status, 200);
	const admin = await (await lib.providerRoute.GET(request("GET"), route)).json();
	assert.equal(admin.admin.clientId, "other-client");
	assert.ok(!JSON.stringify(admin).includes("new-secret-value"));
	assert.ok(!JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all()).includes("new-secret-value"));
	env.testUser.calendarEnabled = false;
	assert.equal((await lib.providerRoute.GET(request("GET"), route)).status, 403);
	assert.equal((await lib.providerRoute.GET(request("GET"), { params: Promise.resolve({ provider: "attacker" }) })).status, 404);
});
