import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-booking-marketing-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

async function bundle(entry, outfile) {
	await build({ entryPoints: [join(root, entry)], outfile: join(outDir, outfile), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", alias: { "@": join(root, "src") } });
	return import(pathToFileURL(join(outDir, outfile)).href);
}

const booking = await bundle("src/lib/booking/marketing.ts", "marketing.mjs");
const store = await bundle("src/lib/marketing/contacts.ts", "contacts.mjs");

function database() {
	const sqlite = new DatabaseSync(":memory:");
	for (const file of readdirSync(join(root, "drizzle-marketing")).sort()) sqlite.exec(readFileSync(join(root, "drizzle-marketing", file), "utf8"));
	const statement = (sql, values = []) => ({
		bind: (...bound) => statement(sql, bound),
		all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
		first: async () => sqlite.prepare(sql).get(...values) ?? null,
		run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
	});
	return { prepare: (sql) => statement(sql), batch: async (statements) => { for (const item of statements) await item.run(); }, sqlite };
}

const mails = [];
const person = { eventId: "book_1", eventName: "Conversa", name: "Ana", email: " Ana@Gmail.com ", noticeText: "Aceito receber", sendConfirmation: async (to, token) => mails.push({ to, token }) };
const capture = await bundle("src/lib/marketing/capture.ts", "capture.mjs");
const direct = (db) => booking.saveBookingMarketing(db, "book_1", booking.parseBookingMarketingInput({ marketingDoubleOptIn: false }));
const contacts = async (db) => (await store.listContacts(db)).contacts.map((c) => ({ email: c.email, status: c.status, tags: c.tags, lists: c.lists.map((l) => l.name) }));

test("a booking adds a consented contact to the default list with the free tag (R9.2, R9.5)", async () => {
	const db = database();
	await direct(db);
	await booking.recordBookingContact(db, person);
	await booking.recordBookingContact(db, person);
	assert.deepEqual(await contacts(db), [{ email: "ana@gmail.com", status: "subscribed", tags: ["agendou-gratis", "reserva-feita"], lists: ["Agendamentos"] }]);
	assert.equal(db.sqlite.prepare("SELECT text FROM marketing_consents LIMIT 1").get().text, "Aceito receber");
});

test("the type chooses the list and tags, and a deleted list falls back to the default", async () => {
	const db = database();
	const list = await store.createMailingList(db, "Clientes");
	const settings = booking.parseBookingMarketingInput({ marketingListId: list.id, marketingTags: "VIP, mentoria", marketingConsent: "", marketingDoubleOptIn: false });
	await booking.saveBookingMarketing(db, "book_1", settings);
	await booking.recordBookingContact(db, person);
	let [contact] = await contacts(db);
	assert.deepEqual(contact.lists, ["Clientes"]);
	assert.deepEqual(contact.tags, ["agendou-gratis", "mentoria", "reserva-feita", "vip"]);
	await store.deleteMailingList(db, list.id);
	await booking.recordBookingContact(db, person);
	[contact] = await contacts(db);
	assert.deepEqual(contact.lists, ["Agendamentos"]);
});

test("booking again does not bring back someone who unsubscribed (R9.6)", async () => {
	const db = database();
	await direct(db);
	await booking.recordBookingContact(db, person);
	const { contacts: [found] } = await store.listContacts(db);
	await store.unsubscribeAll(db, found.id, "teste");
	await booking.recordBookingContact(db, person);
	assert.equal((await contacts(db))[0].status, "unsubscribed");
});

test("a request without the marketing fields changes nothing, and a new list is created once", async () => {
	assert.equal(booking.parseBookingMarketingInput({ name: "x" }), null);
	const db = database();
	const settings = booking.parseBookingMarketingInput({ marketingNewList: "Mentoria", marketingListId: "", marketingTags: "", marketingDoubleOptIn: false });
	await booking.saveBookingMarketing(db, "book_1", settings);
	await booking.saveBookingMarketing(db, "book_1", settings);
	await booking.recordBookingContact(db, person);
	assert.deepEqual((await store.listMailingLists(db)).map((list) => list.name), ["Mentoria"]);
	assert.deepEqual((await contacts(db))[0].lists, ["Mentoria"]);
});

test("when double opt-in is enabled the person joins only after confirming, and is not asked twice", async () => {
	const db = database();
	await booking.saveBookingMarketing(db, "book_1", booking.parseBookingMarketingInput({ marketingDoubleOptIn: true }));
	mails.length = 0;
	assert.deepEqual(await booking.recordBookingContact(db, person), { confirm: true });
	assert.deepEqual(await contacts(db), []);
	assert.equal(mails.length, 1);
	assert.equal(await capture.confirmSubscription(db, mails[0].token), true);
	assert.deepEqual(await contacts(db), [{ email: "ana@gmail.com", status: "subscribed", tags: ["agendou-gratis", "reserva-feita"], lists: ["Agendamentos"] }]);
	assert.equal(db.sqlite.prepare("SELECT source, text FROM marketing_consents").get().source, "agendamento Conversa (confirmado por e-mail)");
	assert.deepEqual(await booking.recordBookingContact(db, person), { confirm: false });
	assert.equal(mails.length, 1);
});

test("answers stay on the contact, and an unproven booking never replaces a kept WhatsApp", async () => {
	const db = database();
	await direct(db);
	const zap = { phone: "5511999999999", text: "Aceito WhatsApp" };
	await booking.recordBookingContact(db, { ...person, fields: { empresa: "ACME" }, whatsapp: zap });
	assert.deepEqual(JSON.parse(db.sqlite.prepare("SELECT fields FROM marketing_contacts").get().fields), { empresa: "ACME" });
	const phone = () => db.sqlite.prepare("SELECT phone FROM marketing_whatsapp WHERE opted_out_at IS NULL").get()?.phone;
	assert.equal(phone(), "5511999999999");
	// The type asks for confirmation and the person is already on the list: another number is not taken.
	await booking.saveBookingMarketing(db, "book_1", booking.parseBookingMarketingInput({ marketingDoubleOptIn: true }));
	await booking.recordBookingContact(db, { ...person, whatsapp: { ...zap, phone: "5511888888888" } });
	assert.equal(phone(), "5511999999999");
});

test("a confirmed booking records the WhatsApp permission and the answers", async () => {
	const db = database();
	await booking.saveBookingMarketing(db, "book_1", booking.parseBookingMarketingInput({ marketingDoubleOptIn: true }));
	mails.length = 0;
	await booking.recordBookingContact(db, { ...person, fields: { empresa: "ACME" }, whatsapp: { phone: "5511999999999", text: "Aceito WhatsApp" } });
	assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM marketing_whatsapp").get().n, 0);
	assert.equal(await capture.confirmSubscription(db, mails[0].token), true);
	assert.deepEqual({ ...db.sqlite.prepare("SELECT phone, text FROM marketing_whatsapp").get() }, { phone: "5511999999999", text: "Aceito WhatsApp" });
	assert.deepEqual(JSON.parse(db.sqlite.prepare("SELECT fields FROM marketing_contacts").get().fields), { empresa: "ACME" });
});

 test("booking double opt-in is disabled unless explicitly enabled", async () => {
 const db = database();
 assert.deepEqual(await booking.recordBookingContact(db, person), { confirm: false });
 assert.equal((await contacts(db)).length, 1);
 });
