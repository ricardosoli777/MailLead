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
			export * from "./src/lib/booking/external-display.ts";
			export * from "./src/lib/booking/google-calendars.ts";
			export * from "./src/lib/booking/google-calendar-settings.ts";
			export * from "./src/lib/booking/google-calendar-settings-utils.ts";
			export { syncBookingToGoogle, syncNewBooking } from "./src/lib/booking/google-sync.ts";
			export * from "./src/lib/booking/external.ts";
			export { recordBooking } from "./src/lib/booking/bookings.ts";
			export { saveOptions } from "./src/lib/booking/options.ts";
			export { readOptions } from "./src/lib/booking/options-utils.ts";
			export { getDb } from "./src/db/index.ts";
			export * as googleCalendarApi from "./src/app/api/booking/google/calendars/route.ts";
			export { GET as googleCallback } from "./src/app/api/booking/google/callback/route.ts";
			export { setTestEnv } from "@/lib/cloudflare";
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
	plugins: [{ name: "google-api-fixture", setup(builder) {
		builder.onResolve({ filter: /^(@\/lib\/cloudflare|@\/lib\/auth\/cookies|next\/server)$/ }, args => ({ path: args.path, namespace: "fixture" }));
		builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: path === "@/lib/cloudflare"
			? "let env; export function setTestEnv(value){env=value;} export function getEnv(){return env;}"
			: path === "@/lib/auth/cookies"
				? "export async function getCurrentUser(env){return env.testUser??null;}"
				: "export const NextResponse={json:(data,init)=>Response.json(data,init),redirect:url=>new Response(null,{status:307,headers:{Location:String(url)}})};", loader: "js" }));
	} }],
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
			if (url.includes("/calendarList?")) return json({ items: [{ id: "owner@example.com", summary: "Primary", primary: true, accessRole: "owner" }] });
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

test("external overlays respect all-day timezone, cancellation and safe origin links", () => {
	const item = {id:"remote",summary:"Title",start:{date:"2026-11-29"},end:{date:"2026-11-30"},htmlLink:"https://calendar.google.com/calendar/event?eid=abc"};
	const value = lib.googleDisplayEvent(item,"connection","Google","America/Sao_Paulo");
	assert.equal(value.startsAt,"2026-11-29T03:00:00.000Z");
	assert.equal(value.allDay,true);
	assert.equal(value.sourceName,"Google");
	assert.ok(value.sourceUrl);
	assert.equal(lib.googleDisplayEvent({...item,status:"cancelled"},"c","G","UTC"),null);
	assert.equal(lib.googleDisplayEvent({...item,end:{date:"2026-11-28"}},"c","G","UTC"),null);
	assert.equal(lib.googleDisplayEvent({...item,htmlLink:"https://calendar.google.com.evil.test/"},"c","G","UTC").sourceUrl,undefined);
	assert.equal(lib.googleDisplayEvent({...item,transparency:"transparent"},"c","G","UTC").blocksTime,false);
});

test("external overlays paginate read-only, deduplicate local booking copies and isolate owners", async(t) => {
	const {env}=await fixture(t);
	await connect(env);
	const bookingId=await book(env);
	const ownId=await lib.googleEventId(bookingId);
	const calls=[];
	const net={fetch:async(url,init)=>{
		calls.push({url,method:init.method});
		if(url.endsWith('/token')) return Response.json({access_token:'access'});
		if(url.includes('/calendarList?'))return Response.json({}, {status:403});
		const page=new URL(url).searchParams.get('pageToken');
		const base={start:{dateTime:at('10:00')},end:{dateTime:at('11:00')}};
		return Response.json(page ? {items:[{...base,id:'second',summary:'Second'}]} : {items:[{...base,id:ownId},{...base,id:'first',summary:'First'}],nextPageToken:'page2'});
	}};
	const result=await lib.externalCalendarDisplay(env,'host',new Date(at('00:00')),new Date(at('23:59')),net);
	assert.equal(result.calendars.length,1);
	assert.equal(result.calendars[0].error,false);
	assert.deepEqual(result.events.map(e=>e.title),['First','Second']);
	assert.ok(calls.every(c=>c.method==='GET'||c.url.endsWith('/token')));
	assert.ok(!JSON.stringify(result).includes('refresh-token-secret'));
	assert.deepEqual(await lib.externalCalendarDisplay(env,'other',new Date(at('00:00')),new Date(at('23:59')),net),{events:[],calendars:[]});
	const failed=await lib.externalCalendarDisplay(env,'host',new Date(at('00:00')),new Date(at('23:59')),{fetch:async()=>Response.json({}, {status:403})});
	assert.equal(failed.calendars[0].error,true);
	assert.deepEqual(failed.events,[]);
});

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

test("owned Google calendars have isolated choices, selected busy calendars and a stable booking destination",async(t)=>{
	const {env,database}=await fixture(t);await connect(env);
	const calls=[];
	const net={fetch:async(url,init)=>{
		calls.push({url,...init});
		if(url.endsWith('/token'))return Response.json({access_token:'access'});
		if(url.includes('/calendarList?'))return Response.json({items:[{id:'owner@example.com',summary:'Principal',primary:true,accessRole:'owner',backgroundColor:'#123456'},{id:'work@group.calendar.google.com',summary:'Trabalho',accessRole:'owner'},{id:'shared',summary:'Alheia',accessRole:'reader'}]});
		if(url.endsWith('/freeBusy')){const body=JSON.parse(init.body);return Response.json({calendars:Object.fromEntries(body.items.map(({id})=>[id,{busy:[{start:at('12:00'),end:at('13:00')}]}]))});}
		return Response.json({});
	}};
	const list=await lib.listGoogleCalendars(env,'host',net);
	assert.deepEqual(list.map(c=>c.id),['primary','work@group.calendar.google.com']);
	assert.equal(list[0].color,'#123456');
	assert.equal(await lib.saveGoogleCalendarSettings(env,'host',{hidden:[],blocking:['foreign'],destination:'primary'},net),false);
	assert.equal(await lib.saveGoogleCalendarSettings(env,'host',{hidden:['primary'],blocking:['work@group.calendar.google.com'],destination:'work@group.calendar.google.com'},net),true);
	const dashboard=await lib.externalCalendarDisplay(env,'host',new Date(at('00:00')),new Date(at('23:59')),net);
	assert.deepEqual(dashboard.calendars.map(calendar=>calendar.name),['Trabalho'],'unselected calendars are absent from the dashboard, not just unchecked');
	assert.ok(calls.some(call=>call.url.endsWith('/freeBusy')&&JSON.parse(call.body).items[0].id==='work@group.calendar.google.com'));
	assert.equal((await lib.getExternalBusy(env,['host'])).closed,false);
	assert.equal(await lib.googleBookingDestination(env,'host','new-booking',true),'work@group.calendar.google.com');
	await lib.saveGoogleCalendarSettings(env,'host',{hidden:[],blocking:[],destination:'primary'},net);
	assert.equal(await lib.googleBookingDestination(env,'host','new-booking',false),'work@group.calendar.google.com');
	assert.equal(await lib.googleBookingDestination(env,'host','legacy-booking',false),'primary');
	assert.deepEqual(await lib.getExternalBusy(env,['host']),{closed:false,busy:[]});
	assert.equal((await lib.googleCalendarSettings(env,'other')).destination,'primary');
	const failing={...net,fetch:async(url,init)=>url.endsWith('/freeBusy')?Response.json({}, {status:503}):net.fetch(url,init)};
	await lib.saveGoogleCalendarSettings(env,'host',{hidden:[],blocking:['primary'],destination:'primary'},failing);
	assert.equal((await lib.getExternalBusy(env,['host'])).closed,true);
});

test("creating a Google calendar is idempotent and unknown outcomes are never retried automatically",async(t)=>{
	const {env}=await fixture(t);await connect(env);let creates=0;
	const id='11111111-1111-4111-8111-111111111111';
	const net={fetch:async(url,init)=>{if(url.endsWith('/token'))return Response.json({access_token:'access'});creates++;assert.equal(JSON.parse(init.body).summary,'Nova agenda');return Response.json({id:'new@group.calendar.google.com'});}};
	const created=await lib.createGoogleCalendar(env,'host','Nova agenda',id,'UTC',net);
	assert.equal(created.id,'new@group.calendar.google.com');
	assert.deepEqual(await lib.createGoogleCalendar(env,'host','Nova agenda',id,'UTC',net),created);
	assert.equal(creates,1);
	const unknown='22222222-2222-4222-8222-222222222222';
	await assert.rejects(lib.createGoogleCalendar(env,'host','Nova agenda',unknown,'UTC',{fetch:async(url)=>{if(url.endsWith('/token'))return Response.json({access_token:'access'});throw new Error('lost response');}}));
	await assert.rejects(lib.createGoogleCalendar(env,'host','Nova agenda',unknown,'UTC',net),code('expired'));
	assert.equal(creates,1);
});

test("renewed authorization survives unavailable old calendars and only explicit valid choices reopen bookings", async (t) => {
	const { env, database } = await fixture(t);
	await connect(env, google({ busy: [["14:00", "15:00"]] }));
	const stale = { hidden: ["primary", "deleted"], blocking: ["primary", "deleted"], destination: "deleted" };
	database.db.prepare("INSERT INTO booking_rules (key,user_id,value,updated_at) VALUES (?,?,?,?)")
		.run(lib.googleCalendarSettingsKey("host"), "host", JSON.stringify(stale), 1);
	// Existing reservations retain their original Google destination even after reviewing choices.
	assert.equal(await lib.googleBookingDestination(env, "host", "existing", true), "deleted");
	const fresh = google();
	assert.equal(await lib.saveGoogleCalendar(env, "host", "new-refresh-token", "UTC", fresh), false);
	assert.equal(await lib.googleRefreshToken(env, "host"), "new-refresh-token");
	assert.ok(!JSON.stringify(database.db.prepare("SELECT value FROM booking_rules").all()).includes("new-refresh-token"));
	assert.deepEqual(await lib.googleCalendarSettings(env, "host"), stale, "no calendar is silently dropped or replaced");
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	assert.equal(await lib.googleCalendarReviewRequired(env, "host"), true);
	const [connection] = await lib.listExternalCalendars(env, "host");
	assert.equal(connection.error, "calendar_unavailable");
	assert.equal(connection.times, 1, "old busy intervals are retained while bookings are paused");
	const calendars = await lib.listGoogleCalendars(env, "host", fresh);
	assert.deepEqual(lib.unavailableGoogleCalendarIds(stale, calendars), ["deleted"]);
	assert.equal(await lib.saveGoogleCalendarSettings(env, "host", stale, fresh), false);
	assert.equal(await lib.saveGoogleCalendarSettings(env, "host", { hidden: [], blocking: ["primary"], destination: "" }, fresh), false);
	assert.equal(await lib.saveGoogleCalendarSettings(env, "host", { hidden: [], blocking: ["primary"], destination: "primary" }, fresh), true);
	assert.equal(await lib.googleCalendarReviewRequired(env, "host"), false);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
	assert.equal(await lib.googleBookingDestination(env, "host", "existing", false), "deleted");
	assert.equal(await lib.googleBookingDestination(env, "host", "new", true), "primary");
});

test("first authorization is retained during an outage and stays closed until a successful reread", async (t) => {
	const { env } = await fixture(t);
	const net = { fetch: async () => Response.json({}, { status: 503 }) };
	assert.equal(await lib.saveGoogleCalendar(env, "host", "fresh-token", "UTC", net), false);
	assert.equal(await lib.googleRefreshToken(env, "host"), "fresh-token");
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	assert.equal(await lib.googleRefreshToken(env, "other"), null);
	await lib.refreshGoogleCalendar(env, "host", google());
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
	assert.equal(await lib.googleCalendarReviewRequired(env, "host"), false);
});

test("deleted destinations pause immediately even without blocking calendars or a pause-on-error policy", async (t) => {
	const { env, database } = await fixture(t);
	await connect(env);
	database.db.prepare("INSERT INTO booking_rules (key,user_id,value,updated_at) VALUES (?,?,?,?)")
		.run(lib.googleCalendarSettingsKey("host"), "host", JSON.stringify({ hidden: [], blocking: [], destination: "deleted" }), 1);
	const view = await lib.updateExternalCalendar(env, "host", "google", { refresh: true }, google());
	assert.equal(view.onError, "keep");
	assert.equal(view.error, "calendar_unavailable");
	assert.equal(view.fails, 1);
	assert.equal(view.reviewRequired, true);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
});

test("freeBusy per-calendar refusal is distinguished from a transient failure and never treated as free", async (t) => {
	const { env } = await fixture(t);
	await connect(env, google({ busy: [["14:00", "15:00"]] }));
	const healthy = google();
	const refused = { fetch: async (url, init) => url.endsWith("/freeBusy")
		? Response.json({ calendars: { primary: { errors: [{ reason: "notFound" }], busy: [] } } })
		: healthy.fetch(url, init) };
	const view = await lib.updateExternalCalendar(env, "host", "google", { refresh: true }, refused);
	assert.equal(view.error, "calendar_unavailable");
	assert.equal(view.times, 1);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	await lib.refreshGoogleCalendar(env, "host", healthy);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
	const outage = { fetch: async (url, init) => url.endsWith("/freeBusy") ? Response.json({}, { status: 503 }) : healthy.fetch(url, init) };
	await lib.refreshGoogleCalendar(env, "host", outage);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false, "normal keep-last-reading policy is preserved outside reconnection/review");
});

test("a read started before reconnection cannot overwrite the renewed token or busy cache", async (t) => {
	const { env } = await fixture(t);
	await connect(env);
	let release, began;
	const paused = new Promise(resolve => { release = resolve; });
	const started = new Promise(resolve => { began = resolve; });
	const old = google({ busy: [["10:00", "11:00"]] });
	const slow = { fetch: async (url, init) => {
		if (url.includes("/calendarList?")) { began(); await paused; }
		return old.fetch(url, init);
	} };
	const reading = lib.refreshGoogleCalendar(env, "host", slow);
	await started;
	assert.equal(await lib.saveGoogleCalendar(env, "host", "renewed-token", "UTC", google({ busy: [["14:00", "15:00"]] })), true);
	release(); await reading;
	assert.equal(await lib.googleRefreshToken(env, "host"), "renewed-token");
	assert.deepEqual((await lib.getExternalBusy(env, ["host"])).busy, [[seconds("14:00"), seconds("15:00")]]);
});

test("stale reads and same-millisecond saves cannot reopen bookings after a failed choices reread", async (t) => {
	const { env } = await fixture(t);
	const now = Date.now();
	t.mock.method(Date, "now", () => now);
	await connect(env);
	let release, began;
	const paused = new Promise(resolve => { release = resolve; });
	const started = new Promise(resolve => { began = resolve; });
	const healthy = google();
	const slow = { fetch: async (url, init) => {
		if (url.includes("/calendarList?")) { began(); await paused; }
		return healthy.fetch(url, init);
	} };
	const reading = lib.refreshGoogleCalendar(env, "host", slow);
	await started;
	const failing = { fetch: async (url, init) => url.endsWith("/freeBusy") ? Response.json({}, { status: 503 }) : healthy.fetch(url, init) };
	assert.equal(await lib.saveGoogleCalendarSettings(env, "host", { hidden: [], blocking: ["primary"], destination: "primary" }, failing), true);
	release(); await reading;
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	assert.equal(await lib.googleCalendarReviewRequired(env, "host"), true);
	await lib.refreshGoogleCalendar(env, "host", healthy);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
});

test("OAuth callback retains authorization for review and the authenticated API exposes recovery without secrets", async t => {
	const { env, database } = await fixture(t);
	env.testUser = { id: "host", calendarEnabled: true };
	lib.setTestEnv(env);
	database.db.prepare("INSERT INTO booking_rules (key,user_id,value,updated_at) VALUES (?,?,?,?)")
		.run(lib.googleCalendarSettingsKey("host"), "host", JSON.stringify({ hidden: [], blocking: ["deleted"], destination: "primary" }), 1);
	t.mock.method(globalThis, "fetch", google().fetch);
	const start = new URL(await lib.startGoogleConnect(env, "host", REDIRECT, "UTC"));
	const callback = await lib.googleCallback(new Request(`${REDIRECT}?code=code&state=${start.searchParams.get("state")}`));
	assert.match(callback.headers.get("Location"), /google=review$/);
	assert.equal(await lib.googleRefreshToken(env, "host"), "refresh-token-secret");
	const response = await lib.googleCalendarApi.GET(new Request("https://mail.example.com/api/booking/google/calendars"));
	assert.equal(response.status, 200);
	assert.match(response.headers.get("Cache-Control"), /private, no-store/);
	const data = await response.json();
	assert.equal(data.reviewRequired, true);
	assert.deepEqual(data.calendars.map(item => item.id), ["primary"]);
	assert.ok(!JSON.stringify(data).includes("refresh-token-secret"));
	assert.ok(!JSON.stringify(data).includes(SECRET));
	env.testUser = null;
	assert.equal((await lib.googleCalendarApi.GET(new Request("https://mail.example.com/api/booking/google/calendars"))).status, 401);
});

test("calendar discovery immediately pauses a newly missing selection and rejects cross-origin changes", async t => {
	const { env, database } = await fixture(t); await connect(env);
	env.testUser = { id: "host", calendarEnabled: true }; lib.setTestEnv(env);
	database.db.prepare("INSERT INTO booking_rules (key,user_id,value,updated_at) VALUES (?,?,?,?)")
		.run(lib.googleCalendarSettingsKey("host"), "host", JSON.stringify({ hidden: [], blocking: ["deleted"], destination: "primary" }), 1);
	t.mock.method(globalThis, "fetch", google().fetch);
	const url = "https://mail.example.com/api/booking/google/calendars";
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
	assert.equal((await (await lib.googleCalendarApi.GET(new Request(url))).json()).reviewRequired, true);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	const body = JSON.stringify({ hidden: [], blocking: ["primary"], destination: "primary" });
	assert.equal((await lib.googleCalendarApi.PUT(new Request(url, { method: "PUT", headers: { Origin: "https://other.example" }, body }))).status, 403);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, true);
	assert.equal((await lib.googleCalendarApi.PUT(new Request(url, { method: "PUT", headers: { Origin: "https://mail.example.com" }, body }))).status, 200);
	assert.equal((await lib.getExternalBusy(env, ["host"])).closed, false);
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
