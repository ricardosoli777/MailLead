import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "calendar-form-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export * from "./src/lib/booking/form-library.ts";
export * from "./src/lib/booking/form-library-utils.ts";
export * from "./src/lib/booking/form-campaigns.ts";
export { getIntake } from "./src/lib/booking/intake.ts";
export { getOptions } from "./src/lib/booking/options.ts";
export { getConfirmationTemplates } from "./src/lib/booking/confirmation-templates.ts";
export { createMailingList, importContacts } from "./src/lib/marketing/contacts.ts";
export { GET as paymentStatus } from "./src/app/api/public/booking/payment-status/route.ts";
export * as formsApi from "./src/app/api/booking/forms/route.ts";
export { setTestEnv } from "@/lib/cloudflare";
`, resolveDir: root }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent", plugins: [{ name: "form-fixture", setup(builder) {
	builder.onResolve({ filter: /^(@\/lib\/cloudflare|@\/lib\/auth\/cookies|next\/server)$/ }, args => ({ path: args.path, namespace: "fixture" }));
	builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: path === "@/lib/cloudflare" ? "let env; export function setTestEnv(value){env=value;} export function getEnv(){return env;}" : path === "@/lib/auth/cookies" ? "export async function getCurrentUser(env){return env.testUser??null;}" : "export const NextResponse={json:(value,init)=>Response.json(value,init)};", loader: "js" }));
} }] });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);
const price = { provider: "stripe", amount: 5000, currency: "brl" };
const definition = (patch = {}) => lib.readCalendarForm({ name: "Consulta", confirmationSubject: "Reserva: {eventName}", confirmationBody: "Confirmada em {when}", intake: { fields: [{ key: "topic", label: "Assunto", required: true }] }, ...patch }, "form1");

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id,email,password_hash,name,created_at) VALUES ('owner','owner@example.com','hash','Owner',1),('other','other@example.com','hash','Other',1)");
	for (const [id, user] of [["meeting1", "owner"], ["meeting2", "owner"], ["meeting3", "other"]]) database.db.prepare("INSERT INTO booking_events (id,user_id,name,slug,duration_minutes,created_at,updated_at) VALUES (?,?,?,?,30,1,1)").run(id, user, id, id);
	const env = { DB: database }, db = lib.getDb(env);
	await lib.writeValue(db, lib.libraryKey("form1"), "owner", definition());
	return { env, db, database };
}

test("one stored form serves two meetings; edits resolve dynamically and cannot cross accounts", async t => {
	const { db } = await fixture(t);
	assert.equal((await lib.listCalendarForms(db, "other")).length, 0);
	await assert.rejects(() => lib.prepareCalendarForm(db, "other", { calendarFormId: "form1" }), /conta/);
	for (const id of ["meeting1", "meeting2"]) await lib.saveCalendarFormLink(db, id, "owner", { calendarFormId: "form1" });
	assert.deepEqual(await lib.linkedMeetingIds(db, "owner", "form1"), ["meeting1", "meeting2"]);
	await lib.writeValue(db, lib.libraryKey("form1"), "owner", definition({ payment: price, thankYouUrl: "https://example.com/thanks", confirmationSubject: "Novo assunto", intake: { fields: [{ key: "topic", label: "Novo campo", required: true }] } }));
	for (const id of ["meeting1", "meeting2"]) {
		assert.equal((await lib.getIntake(db, id)).fields[0].label, "Novo campo");
		assert.deepEqual((await lib.getOptions(db, id)).payment, price);
		assert.equal((await lib.getOptions(db, id)).thankYouUrl, "https://example.com/thanks");
		assert.equal((await lib.getConfirmationTemplates(db, [id])).get(id).subject, "Novo assunto");
	}
	assert.equal((await lib.getIntake(db, "meeting3")).fields.length, 0);
	assert.equal((await lib.getOptions(db, "meeting3")).payment, undefined);
	await assert.rejects(() => lib.deleteCalendarForm(db, "owner", "form1"), /vinculado/);
	for (const id of ["meeting1", "meeting2"]) await lib.saveCalendarFormLink(db, id, "owner", { calendarFormId: "" });
	await lib.deleteCalendarForm(db, "owner", "form1");
	assert.equal(await lib.getCalendarForm(db, "owner", "form1"), null);
});

test("unsafe thank-you destinations and malformed prices are rejected; double opt-in starts disabled", () => {
	assert.equal(definition().doubleOptIn, false);
	assert.equal(definition({ doubleOptIn: true }).doubleOptIn, true);
	for (const thankYouUrl of ["javascript:alert(1)", "data:text/html,x", "/thanks", "https://user:pass@example.com"]) assert.throws(() => definition({ thankYouUrl }));
	assert.throws(() => definition({ payment: { ...price, amount: 0 } }));
});

test("form API requires a calendar session and same-origin writes, with account ownership", async t => {
	const { env } = await fixture(t);
	lib.setTestEnv(env);
	const request = (method, body, origin = "https://mail.example.com") => new Request("https://mail.example.com/api/booking/forms?id=form1", { method, headers: { Origin: origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
	assert.equal((await lib.formsApi.GET(request("GET"))).status, 401);
	env.testUser = { id: "other", calendarEnabled: false, isPrimaryAdmin: false };
	assert.equal((await lib.formsApi.GET(request("GET"))).status, 403);
	env.testUser.calendarEnabled = true;
	assert.equal((await lib.formsApi.POST(request("POST", definition(), "https://other.example.com"))).status, 403);
	assert.equal((await lib.formsApi.PUT(request("PUT", definition()))).status, 404);
	assert.equal((await lib.formsApi.DELETE(request("DELETE"))).status, 404);
	const created = await lib.formsApi.POST(request("POST", definition({ name: "Other form" })));
	assert.equal(created.status, 201);
	const data = await (await lib.formsApi.GET(request("GET"))).json();
	assert.equal(data.forms.length, 1);
	assert.equal(data.forms[0].name, "Other form");
	assert.equal((await lib.formsApi.POST(request("POST", definition({ payment: price })))).status, 400);
});

test("payment return reveals the thank-you URL only for verified paid and confirmed bookings", async t => {
	const { db, env, database } = await fixture(t);
	await lib.saveCalendarFormLink(db, "meeting1", "owner", { calendarFormId: "form1" });
	await lib.writeValue(db, lib.libraryKey("form1"), "owner", definition({ thankYouUrl: "https://example.com/thanks" }));
	database.db.exec("INSERT INTO bookings (id,user_id,event_id,event_name,guest_name,guest_email,starts_at,ends_at,time_zone,token_hash,status,created_at,updated_at) VALUES ('booking1','owner','meeting1','Meeting','Ana','ana@example.com',2000000000,2000003600,'UTC','hash','awaiting_payment',1,1)");
	database.db.exec("INSERT INTO booking_payments (booking_id,provider,provider_id,amount,currency,status,expires_at,confirmation_token,created_at,updated_at) VALUES ('booking1','stripe','cs_test_1234567890123456',5000,'brl','pending',2000000000,'sealed',1,1)");
	lib.setTestEnv(env);
	const request = () => new Request("https://mail.example.com/api/public/booking/payment-status?session_id=cs_test_1234567890123456&result=success");
	assert.deepEqual(await (await lib.paymentStatus(request())).json(), { status: "pending" });
	database.db.exec("UPDATE booking_payments SET status='paid'; UPDATE bookings SET status='pending'");
	assert.deepEqual(await (await lib.paymentStatus(request())).json(), { status: "awaitingApproval" });
	database.db.exec("UPDATE bookings SET status='confirmed'");
	assert.deepEqual(await (await lib.paymentStatus(request())).json(), { status: "paid", thankYouUrl: "https://example.com/thanks" });
	database.db.exec("UPDATE booking_payments SET status='late_paid'");
	assert.deepEqual(await (await lib.paymentStatus(request())).json(), { status: "unavailable" });
});

test("campaign outbox waits for confirmed booking and list eligibility, and never restarts a flow", async t => {
	const { db, env, database } = await fixture(t);
	const marketing = new lib.SqliteDatabase(":memory:"); t.after(() => marketing.db.close());
	for (const file of readdirSync(join(root, "drizzle-marketing")).sort()) marketing.db.exec(readFileSync(join(root, "drizzle-marketing", file), "utf8"));
	env.MARKETING_DB = marketing;
	const list = await lib.createMailingList(marketing, "Clientes");
	const graph = { start: { x: 0, y: 0 }, nodes: [{ id: "end", type: "exit", x: 1, y: 1 }], edges: [{ from: "start", to: "end", branch: "" }] };
	marketing.db.prepare("INSERT INTO marketing_flows (id,name,list_id,trigger_tag,steps,status,created_at) VALUES ('flow1','Campaign',?,'',?,'active',1)").run(list.id, JSON.stringify(graph));
	await lib.writeValue(db, lib.libraryKey("form1"), "owner", definition({ listId: list.id, campaignId: "flow1" }));
	await lib.saveCalendarFormLink(db, "meeting1", "owner", { calendarFormId: "form1" });
	database.db.exec("INSERT INTO bookings (id,user_id,event_id,event_name,guest_name,guest_email,starts_at,ends_at,time_zone,token_hash,status,created_at,updated_at) VALUES ('booking1','owner','meeting1','Meeting','Ana','ana@example.com',2000000000,2000003600,'UTC','hash','awaiting_payment',1,1)");
	await lib.queueFormCampaign(env, "meeting1", "booking1", "owner");
	const now = Date.now() + 20_000;
	const count = () => marketing.db.prepare("SELECT COUNT(*) AS n FROM marketing_flow_runs").get().n;
	await lib.runFormCampaigns(env, now); assert.equal(count(), 0);
	database.db.exec("UPDATE bookings SET status='confirmed'");
	await lib.runFormCampaigns(env, now); assert.equal(count(), 0);
	await lib.importContacts(marketing, [{ line: 1, email: "ana@example.com", name: "Ana", fields: {} }], { listId: list.id, consent: { source: "Test", text: "Aceito", consentedAt: now }, tags: [], origin: "agendamento", now });
	await lib.runFormCampaigns(env, now); assert.equal(count(), 1);
	await lib.queueFormCampaign(env, "meeting1", "booking1", "owner");
	await lib.runFormCampaigns(env, now + 1000); assert.equal(count(), 1);
});
