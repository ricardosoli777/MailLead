import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "booking-sms-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export * as schema from "./src/db/schema/index.ts";
export * from "./src/lib/booking/sms.ts";
export * from "./src/lib/booking/sms-utils.ts";
export { sendSms, registerSenderName } from "./src/lib/booking/sms-providers.ts";
`, resolveDir: root, loader: "ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent" });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const base = { provider: "twilio", from: "+14155550100", accountSid: `AC${"a".repeat(32)}`, leadMinutes: 120, dailyLimit: 20, countries: ["+55"] };
const phone = "5511999990000";

function providerCalls(t, status = 201) {
	const calls = [];
	const real = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		calls.push({ url: String(url), headers: init.headers, body: init.body });
		return new Response(JSON.stringify(status < 300 ? {} : { code: 21610, message: `Number +${phone} unsubscribed` }), { status });
	};
	t.after(() => { globalThis.fetch = real; });
	return calls;
}

test("settings need a usable provider, sender, limit and countries", () => {
	assert.deepEqual(lib.readSmsConfig(base).countries, ["55"]);
	assert.equal(lib.smsProblem(base), null);
	assert.deepEqual([{ from: "Ricardo.Soares" }, { countries: ["Brasil"] }, { dailyLimit: 0 }, { accountSid: "x" }].map((bad) => lib.smsProblem({ ...base, ...bad })), ["from", "countries", "dailyLimit", "accountSid"]);
	for (const bad of [{ provider: "other" }, { from: "" }, { accountSid: "x" }, { dailyLimit: 0 }, { dailyLimit: 10_000 }, { countries: [] }, { countries: ["abc"] }, { leadMinutes: 7 }]) {
		assert.equal(lib.readSmsConfig({ ...base, ...bad }), null, JSON.stringify(bad));
	}
	assert.equal(lib.readSmsConfig({ ...base, provider: "zernio", from: "ACME", accountSid: "" }).from, "ACME");
	assert.equal(lib.countryAllowed("5511999990000", ["55"]), true);
	assert.equal(lib.countryAllowed("882123456789", ["55"]), false);
});

test("the reminder fits one plain segment and keeps the stop link", () => {
	const stopUrl = "https://mail.example.com.br/sms/abcdefghij123456";
	const text = lib.smsReminderText({ locale: "pt-BR", eventName: "Reunião de apresentação e alinhamento do projeto anual de expansão", hostName: "João Conceição", startsAt: new Date("2030-03-04T13:00:00Z"), timeZone: "America/Sao_Paulo", stopUrl });
	assert.ok(text.length <= 160, String(text.length));
	assert.ok(text.endsWith(`Parar: ${stopUrl}`));
	assert.match(text, /^Lembrete: Reuniao de apresentacao.*04\/03.*10:00/);
	assert.match(text, /^[\x20-\x7e]+$/);
});

test("providers get the right call, and a refusal never repeats the number", async (t) => {
	const calls = providerCalls(t);
	await lib.sendSms(base, "token", `+${phone}`, "oi", "once");
	await lib.sendSms({ provider: "zernio", from: "ACME", accountSid: "" }, "key", `+${phone}`, "oi", "once");
	assert.match(calls[0].url, /api\.twilio\.com\/2010-04-01\/Accounts\/AC/);
	assert.equal(new URLSearchParams(calls[0].body).get("From"), "+14155550100");
	assert.equal(calls[1].url, "https://zernio.com/api/v1/sms/messages");
	assert.equal(calls[1].headers["Idempotency-Key"], "once");
	providerCalls(t, 400);
	await assert.rejects(lib.sendSms(base, "token", `+${phone}`, "oi", "once"), (error) => /400\/21610/.test(error.message) && !error.message.includes(phone));
});

test("the sender name is registered with the saved key, and only for Zernio with a name", async (t) => {
	const { env } = await fixture(t);
	const calls = providerCalls(t);
	await assert.rejects(lib.registerSender(env, "owner"), /first/);
	await lib.saveSmsConfig(env, "owner", lib.readSmsConfig({ ...base, provider: "zernio", from: "ACME", accountSid: "" }), "segredo-zernio", "https://mail.example.com.br");
	await lib.registerSender(env, "owner");
	assert.equal(calls[0].url, "https://zernio.com/api/v1/sms/sender-ids");
	assert.equal(calls[0].headers.Authorization, "Bearer segredo-zernio");
	assert.deepEqual(JSON.parse(calls[0].body), { senderId: "ACME" });
	assert.equal(calls.length, 1);
	assert.equal(lib.isSenderName("+5511999990000"), false);
	assert.equal(lib.isSenderName("12345"), false);
});

async function fixture(t) {
	const folder = mkdtempSync(join(directory, "db-"));
	const DB = new lib.SqliteDatabase(join(folder, "app.db"));
	t.after(() => DB.db.close());
	await lib.applyMigrations(DB, join(root, "drizzle", "migrations"));
	const env = { DB, CONFIG_ENCRYPTION_KEY: "k".repeat(32) };
	const db = lib.getDb(env);
	await db.insert(lib.schema.users).values({ id: "owner", email: "owner@exemplo.com.br", name: "Dona", passwordHash: "x" });
	const now = new Date("2030-03-04T12:00:00Z");
	const booking = async (id, hours, askedAt = new Date("2030-03-01T00:00:00Z")) => {
		const startsAt = new Date(now.getTime() + hours * 3_600_000);
		await db.insert(lib.schema.calendarEvents).values({ id: `evt-${id}`, userId: "owner", title: "Consulta", startsAt, endsAt: new Date(startsAt.getTime() + 1_800_000) });
		await db.insert(lib.schema.bookings).values({ id,userId: "owner", eventId: "type", eventName: "Consulta", guestName: "Ana", guestEmail: "ana@exemplo.com.br", guestEmails: "[]", phone: "", details: "", location: "", startsAt, endsAt: new Date(startsAt.getTime() + 1_800_000), timeZone: "UTC", calendarIds: JSON.stringify([`evt-${id}`]), tokenHash: `hash-${id}`, locale: "pt-BR", status: "confirmed" });
		await lib.recordSmsConsent(db, "owner", id, phone, askedAt);
	};
	await lib.saveSmsConfig(env, "owner", lib.readSmsConfig(base), "segredo-do-provedor", "https://mail.example.com.br/");
	return { env, db, now, booking };
}

test("one reminder per booking, only when due, and never right after booking", async (t) => {
	const { env, db, now, booking } = await fixture(t);
	const calls = providerCalls(t);
	await booking("due", 1);
	await booking("later", 20);
	await booking("just-booked", 1.5, now);
	assert.equal(await lib.runSmsReminders(env, now), 1);
	assert.equal(await lib.runSmsReminders(env, now), 0);
	assert.equal(calls.length, 1);
	assert.equal(new URLSearchParams(calls[0].body).get("To"), `+${phone}`);
	assert.deepEqual((await db.select().from(lib.schema.bookingMessages)).map((row) => [row.bookingId, row.status]), [["due", "sent"]]);
	const stored = JSON.stringify(await db.select().from(lib.schema.bookingRules));
	assert.ok(!stored.includes("segredo-do-provedor"));
});

test("a number that stopped, or is past its daily share, gets nothing more", async (t) => {
	const { env, db, now, booking } = await fixture(t);
	const calls = providerCalls(t);
	for (const id of ["a", "b", "c"]) await booking(id, 1);
	assert.equal(await lib.runSmsReminders(env, now), 3);
	assert.equal(calls.length, 2);
	assert.equal((await db.select().from(lib.schema.bookingMessages)).filter((row) => row.status === "failed").length, 1);
	await booking("d", 25);
	const row = (await db.select().from(lib.schema.bookingRules)).find((item) => item.key === "sms:d");
	const { token } = JSON.parse(row.value);
	assert.equal(await lib.stopSms(db, "unknown-token-00"), false);
	assert.equal(await lib.stopSms(db, token), true);
	assert.equal(await lib.stopSms(db, token), true);
	await booking("e", 25);
	assert.equal(await lib.runSmsReminders(env, new Date(now.getTime() + 24 * 3_600_000)), 0);
	assert.equal(calls.length, 2);
});

test("simultaneous sends cannot pass the daily limit or the share of one number", async (t) => {
	const { env, db } = await fixture(t);
	const calls = providerCalls(t);
	await lib.saveSmsConfig(env, "owner", lib.readSmsConfig({ ...base, dailyLimit: 3 }), "", "https://mail.example.com.br");
	const send = (number) => lib.deliverSms(env, "owner", number, "oi", number).then(() => "sent", (error) => error.message);
	const toOne = await Promise.all([phone, phone, phone, phone].map(send));
	assert.equal(toOne.filter((result) => result === "sent").length, 2);
	// What one number was refused is handed back to the day.
	const others = await Promise.all(["5511999990001", "5511999990002", "5511999990003"].map(send));
	assert.equal(others.filter((result) => result === "sent").length, 1);
	assert.equal(calls.length, 3);
});
