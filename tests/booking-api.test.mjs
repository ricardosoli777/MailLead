import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "booking-api-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export * as schema from "./src/db/schema/index.ts";
export { queryBookings, ownedBooking } from "./src/lib/booking/query.ts";
export { notifyBookingWebhooks } from "./src/lib/booking/webhooks.ts";
export { publicBooking } from "./src/lib/booking/public-record.ts";
`, resolveDir: root, loader: "ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent" });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

async function fixture(t) {
	const folder = mkdtempSync(join(directory, "db-"));
	const DB = new lib.SqliteDatabase(join(folder, "app.db"));
	t.after(() => DB.db.close());
	await lib.applyMigrations(DB, join(root, "drizzle", "migrations"));
	const queued = [];
	const env = { DB, OUTBOUND_QUEUE: { send: async (message, options) => queued.push({ message, options }) } };
	const db = lib.getDb(env);
	for (const id of ["owner", "other"]) await db.insert(lib.schema.users).values({ id, email: `${id}@exemplo.com.br`, name: id, passwordHash: "x" });
	const booking = (id, userId, startsAt, status = "confirmed") => db.insert(lib.schema.bookings).values({ id, userId, eventId: "type", eventName: "Consulta", guestName: "Ana", guestEmail: "ana@exemplo.com.br", guestEmails: "[]", phone: "", details: "resposta reservada", location: "", startsAt: new Date(startsAt), endsAt: new Date(Date.parse(startsAt) + 1_800_000), timeZone: "UTC", calendarIds: "[\"cal-secreto\"]", tokenHash: `hash-${id}`, locale: "pt-BR", status });
	await booking("a", "owner", "2030-03-04T10:00:00Z");
	await booking("b", "owner", "2030-03-06T10:00:00Z", "canceled");
	await booking("c", "other", "2030-03-05T10:00:00Z");
	return { env, db, queued };
}

test("a key reads only its owner's bookings, filtered as asked", async (t) => {
	const { env } = await fixture(t);
	const ids = async (query) => (await lib.queryBookings(env, "owner", { limit: 50, ...query })).map((row) => row.id);
	assert.deepEqual(await ids({}), ["b", "a"]);
	assert.deepEqual(await ids({ status: "confirmed" }), ["a"]);
	assert.deepEqual(await ids({ from: new Date("2030-03-04T10:00:00Z"), to: new Date("2030-03-06T10:00:00Z") }), ["a"]);
	assert.deepEqual(await ids({ limit: 1 }), ["b"]);
	assert.equal(await lib.ownedBooking(env, "owner", "c"), null);
});

test("what leaves the app carries no secret, calendar id or typed answer", async (t) => {
	const { env } = await fixture(t);
	const text = JSON.stringify(lib.publicBooking(await lib.ownedBooking(env, "owner", "a")));
	assert.ok(text.includes("ana@exemplo.com.br"));
	for (const secret of ["hash-a", "cal-secreto", "resposta reservada", "tokenHash"]) assert.ok(!text.includes(secret), secret);
});

test("only the owner's webhooks that picked the event get it, through the queue", async (t) => {
	const { env, db, queued } = await fixture(t);
	const hook = (id, userId, events, enabled = true) => db.insert(lib.schema.webhooks).values({ id, userId, url: "https://exemplo.com.br/hook", secret: "s", events: JSON.stringify(events), enabled });
	await hook("yes", "owner", ["booking.canceled"]);
	await hook("other-event", "owner", ["booking.created", "message.inbound"]);
	await hook("off", "owner", ["booking.canceled"], false);
	await hook("stranger", "other", ["booking.canceled"]);
	await lib.notifyBookingWebhooks(env, "b", "canceled");
	await lib.notifyBookingWebhooks(env, "missing", "canceled");
	const deliveries = await db.select().from(lib.schema.webhookDeliveries);
	assert.deepEqual(deliveries.map((row) => [row.webhookId, row.eventType, row.status, row.attempts]), [["yes", "booking.canceled", "pending", 0]]);
	const body = JSON.parse(deliveries[0].payload);
	assert.equal(body.type, "booking.canceled");
	assert.equal(body.data.id, "b");
	assert.deepEqual(queued.map((item) => [item.message.kind, item.message.deliveryId, item.options.delaySeconds]), [["webhook.retry", deliveries[0].id, 0]]);
});
