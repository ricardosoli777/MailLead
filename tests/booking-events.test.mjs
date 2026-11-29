import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-events-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { markBookingEvent } from "./src/lib/booking/events.ts";
			export { runBookingReminders } from "./src/lib/booking/reminders.ts";
			export { importContacts, createMailingList } from "./src/lib/marketing/contacts.ts";
			export { createFlow, runFlows } from "./src/lib/marketing/flows.ts";
			export { fromTree } from "./src/lib/marketing/flows-utils.ts";
			export * from "./src/lib/booking/embed-domains-utils.ts";
			export { embedAncestors, saveEmbedDomains, getEmbedDomains } from "./src/lib/booking/embed-domains.ts";
			export { allowEmbedding } from "./src/lib/security/embed.ts";
			export { getDb } from "./src/db/index.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-events-entry.ts",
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

/** MARKETING_DB as the marketing tests build it: it takes the numbered parameters D1 does. */
function marketingDatabase() {
	const sqlite = new DatabaseSync(":memory:");
	for (const file of readdirSync(join(root, "drizzle-marketing")).sort()) sqlite.exec(readFileSync(join(root, "drizzle-marketing", file), "utf8"));
	const statement = (sql, values = []) => ({
		bind: (...bound) => statement(sql, bound),
		all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
		first: async () => sqlite.prepare(sql).get(...values) ?? null,
		run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
	});
	return { prepare: (sql) => statement(sql), batch: async (statements) => { for (const item of statements) await item.run(); }, db: sqlite };
}

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	const marketing = marketingDatabase();
	t.after(() => { database.db.close(); marketing.db.close(); });
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec(`INSERT INTO users (id, email, password_hash, name, is_primary_admin, booking_username, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1, 'ana', 1);
		INSERT INTO users (id, email, password_hash, name, is_primary_admin, created_at) VALUES ('other', 'other@example.com', 'hash', 'Other', 0, 1)`);
	const list = await lib.createMailingList(marketing, "Clientes");
	await lib.importContacts(marketing, [{ line: 1, email: "bia@example.net", name: "Bia", fields: {} }], { listId: list.id, consent: { source: "teste", text: "Aceito", consentedAt: 1 }, tags: [], origin: "teste", now: 1 });
	const tags = () => marketing.db.prepare("SELECT tag FROM marketing_contact_tags ORDER BY tag").all().map((row) => row.tag);
	return { env: { DB: database, MARKETING_DB: marketing }, database, marketing, list, tags };
}

const guest = { userId: "host", guestEmail: "Bia@example.net" };

test("each event leaves the tag that says where the person stands (R9.3)", async (t) => {
	const { env, tags, marketing } = await fixture(t);
	await lib.markBookingEvent(env, guest, "created", 10);
	await lib.markBookingEvent(env, guest, "rescheduled", 11);
	assert.deepEqual(tags(), ["reserva-feita", "reserva-remarcada"]);
	await lib.markBookingEvent(env, guest, "canceled", 12);
	assert.deepEqual(tags(), ["reserva-cancelada"]);
	await lib.markBookingEvent(env, guest, "created", 13);
	assert.deepEqual(tags(), ["reserva-feita"]);
	await lib.markBookingEvent(env, guest, "created", 20);
	assert.equal(marketing.db.prepare("SELECT created_at FROM marketing_contact_tags").get().created_at, 20, "the date is renewed");
	await lib.markBookingEvent(env, guest, "declined", 21);
	assert.deepEqual(tags(), [], "a refusal invites nobody back");
});

test("an event adds no person, and only the primary administrator's bookings count", async (t) => {
	const { env, tags, marketing } = await fixture(t);
	await lib.markBookingEvent(env, { userId: "host", guestEmail: "nobody@example.net" }, "created");
	await lib.markBookingEvent(env, { userId: "other", guestEmail: "bia@example.net" }, "created");
	assert.deepEqual(tags(), []);
	assert.equal(marketing.db.prepare("SELECT COUNT(*) AS n FROM marketing_contacts").get().n, 1);
});

test("a funnel starts from a booking tag, and never for whoever unsubscribed (R9.6)", async (t) => {
	const { env, marketing, list } = await fixture(t);
	await lib.importContacts(marketing, [{ line: 1, email: "caio@example.net", name: "Caio", fields: {} }], { listId: list.id, consent: { source: "teste", text: "Aceito", consentedAt: 1 }, tags: [], origin: "teste", now: 1 });
	marketing.db.exec("UPDATE marketing_list_members SET unsubscribed_at = 5 WHERE contact_id = (SELECT id FROM marketing_contacts WHERE email = 'caio@example.net')");
	const graph = lib.fromTree([{ id: "tag01", type: "tag", action: "add", tag: "recebido" }]);
	const flow = await lib.createFlow(marketing, { name: "Volta", listId: list.id, triggerTag: "reserva-cancelada", goalTag: "reserva-feita", graph });
	marketing.db.prepare("UPDATE marketing_flows SET status = 'active', activated_at = 100 WHERE id = ?").run(flow);
	await lib.markBookingEvent(env, guest, "canceled", 200);
	await lib.markBookingEvent(env, { userId: "host", guestEmail: "caio@example.net" }, "canceled", 200);
	await lib.runFlows(marketing, 300);
	const runs = marketing.db.prepare("SELECT c.email FROM marketing_flow_runs r JOIN marketing_contacts c ON c.id = r.contact_id").all().map((row) => row.email);
	assert.deepEqual(runs, ["bia@example.net"]);
});

test("a day after the meeting it counts as held, once, unless removed from the calendar", async (t) => {
	const { env, database, tags } = await fixture(t);
	const now = new Date("2030-01-10T12:00:00Z");
	const seconds = (iso) => Math.floor(new Date(iso).getTime() / 1000);
	const add = (id, email, end, calendarId) => database.db.prepare("INSERT INTO bookings (id, user_id, event_id, event_name, guest_name, guest_email, starts_at, ends_at, time_zone, status, calendar_ids, token_hash, created_at, updated_at) VALUES (?, 'host', 'e', 'Intro', 'Bia', ?, ?, ?, 'UTC', 'confirmed', ?, ?, 1, 1)")
		.run(id, email, seconds(end) - 3600, seconds(end), JSON.stringify([calendarId]), id);
	add("gone", "bia@example.net", "2030-01-09T10:00:00Z", "missing");
	await lib.runBookingReminders(env, now);
	assert.deepEqual(tags(), []);
	database.db.prepare("INSERT INTO calendar_events (id, user_id, title, starts_at, ends_at, created_at, updated_at) VALUES ('cal1', 'host', 'Intro com Bia', 1, 2, 1, 1)").run();
	add("recent", "bia@example.net", "2030-01-10T10:00:00Z", "cal1");
	await lib.runBookingReminders(env, now);
	assert.deepEqual(tags(), [], "still within the day the owner has to mark an absence");
	add("held", "bia@example.net", "2030-01-09T11:00:00Z", "cal1");
	await lib.runBookingReminders(env, now);
	assert.deepEqual(tags(), ["reserva-concluida"]);
	await lib.markBookingEvent(env, guest, "no_show");
	await lib.runBookingReminders(env, now);
	assert.deepEqual(tags(), ["reserva-faltou"], "the absence is not overwritten");
});

test("the owner's sites are the only ones that may frame the page (R17.3)", async (t) => {
	const { env } = await fixture(t);
	assert.equal(await lib.embedAncestors(env, "/embed/ana"), "*");
	assert.deepEqual(lib.readDomains(["https://www.Meusite.com.br/pagina?x=1", "", "*.loja.com", "meusite.com.br"]), ["meusite.com.br", "loja.com"]);
	for (const bad of ["a b", "localhost", "site.com; script-src *", "*", "'self'", "site.com:8080 x", "127.0.0.1"]) assert.equal(lib.readDomains([bad]), null, bad);
	assert.equal(lib.readDomains("site.com"), null);
	await lib.saveEmbedDomains(lib.getDb(env), "host", ["loja.com"]);
	assert.equal(await lib.embedAncestors(env, "/embed/ana/conversa"), "'self' https://loja.com https://*.loja.com");
	assert.equal(await lib.embedAncestors(env, "/embed/ANA"), "'self' https://loja.com https://*.loja.com");
	assert.equal(await lib.embedAncestors({ DB: null }, "/embed/ana"), "'self'", "a failed lookup frames nowhere");
	const page = new Response("<html></html>", { headers: { "Content-Type": "text/html", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "default-src 'self'; frame-ancestors 'self'" } });
	const limited = lib.allowEmbedding("/embed/ana", page, await lib.embedAncestors(env, "/embed/ana"));
	assert.equal(limited.headers.get("Content-Security-Policy"), "default-src 'self'; frame-ancestors 'self' https://loja.com https://*.loja.com");
});
