import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "booking-polls-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export * as schema from "./src/db/schema/index.ts";
export * from "./src/lib/booking/polls.ts";
export { readPollInput, readVote, tally, MAX_VOTES } from "./src/lib/booking/polls-utils.ts";
`, resolveDir: root, loader: "ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent" });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

const first = "2030-03-04T10:00:00.000Z";
const second = "2030-03-05T10:00:00.000Z";
const input = { title: "Planejamento", durationMinutes: 45, timeZone: "America/Sao_Paulo", options: [second, first] };

async function fixture(t) {
	const folder = mkdtempSync(join(directory, "db-"));
	const DB = new lib.SqliteDatabase(join(folder, "app.db"));
	t.after(() => DB.db.close());
	await lib.applyMigrations(DB, join(root, "drizzle", "migrations"));
	const db = lib.getDb({ DB });
	for (const id of ["owner", "other"]) await db.insert(lib.schema.users).values({ id, email: `${id}@exemplo.com.br`, name: id, passwordHash: "x" });
	const poll = await lib.createPoll(db, "owner", lib.readPollInput(input));
	return { db, poll: await lib.findPoll(db, poll.id) };
}

test("a poll needs a title and at least two different future times", () => {
	assert.deepEqual(lib.readPollInput(input).options, [first, second]);
	assert.equal(lib.readPollInput({ ...input, title: " " }), null);
	assert.equal(lib.readPollInput({ ...input, options: [first, first] }), null);
	assert.equal(lib.readPollInput({ ...input, options: [first, "2000-01-01T00:00:00Z"] }), null);
	assert.equal(lib.readPollInput({ ...input, durationMinutes: 0 }), null);
	assert.equal(lib.readPollInput({ ...input, timeZone: "Nowhere/Zone" }).timeZone, "UTC");
	assert.deepEqual(lib.readVote({ name: " Ana ", choices: [second, "2031-01-01T00:00:00.000Z"] }, { options: [first, second] }), { name: "Ana", choices: [second] });
	assert.equal(lib.readVote({ name: "", choices: [first] }, { options: [first] }), null);
});

test("votes add up, stop at the limit and when closed, and stay with their owner", async (t) => {
	const { db, poll } = await fixture(t);
	assert.equal(await lib.addVote(db, poll, { name: "Ana", choices: [first] }), "saved");
	assert.equal(await lib.addVote(db, poll, { name: "Bia", choices: [first, second] }), "saved");
	const [listed] = await lib.listPolls(db, "owner");
	assert.deepEqual(lib.tally(listed.options, listed.votes), { [first]: 2, [second]: 1 });
	assert.deepEqual(await lib.listPolls(db, "other"), []);
	await lib.removeVote(db, poll, listed.votes[0].id);
	assert.equal((await lib.pollVotes(db, poll)).length, 1);
	for (let count = 1; count < lib.MAX_VOTES; count++) await lib.addVote(db, poll, { name: `p${count}`, choices: [] });
	assert.equal(await lib.addVote(db, poll, { name: "late", choices: [] }), "full");
	await lib.setPollClosed(db, poll, true);
	assert.equal(await lib.addVote(db, await lib.findPoll(db, poll.id), { name: "late", choices: [] }), "closed");
	assert.equal(await lib.findPoll(db, "%"), null);
});

test("two screens choosing different times leave one meeting; reopening frees the choice", async (t) => {
	const { db, poll } = await fixture(t);
	const results = await Promise.all([lib.choosePollTime(db, poll, first), lib.choosePollTime(db, poll, second)]);
	assert.deepEqual(results.sort(), ["decided", "saved"]);
	assert.equal((await db.select().from(lib.schema.calendarEvents)).length, 1);
	const closed = await lib.findPoll(db, poll.id);
	await lib.setPollClosed(db, closed, false);
	const other = closed.chosen === first ? second : first;
	assert.equal(await lib.choosePollTime(db, await lib.findPoll(db, poll.id), other), "saved");
});

test("choosing a time closes the poll and puts one meeting in the calendar; deleting keeps it", async (t) => {
	const { db, poll } = await fixture(t);
	await lib.addVote(db, poll, { name: "Ana", choices: [second] });
	assert.equal(await lib.choosePollTime(db, poll, "2031-01-01T00:00:00.000Z"), "unknown");
	assert.equal(await lib.choosePollTime(db, poll, second), "saved");
	// A second click that read the poll before it closed adds no second meeting.
	assert.equal(await lib.choosePollTime(db, poll, second), "saved");
	const closed = await lib.findPoll(db, poll.id);
	assert.deepEqual([closed.closed, closed.chosen], [true, second]);
	assert.equal(await lib.choosePollTime(db, closed, first), "decided");
	await lib.removePoll(db, closed);
	assert.equal(await lib.findPoll(db, poll.id), null);
	assert.deepEqual(await db.select().from(lib.schema.bookingRules), []);
	const events = await db.select().from(lib.schema.calendarEvents);
	assert.deepEqual(events.map((event) => [event.userId, event.title, event.description, event.endsAt.getTime() - event.startsAt.getTime()]), [["owner", "Planejamento", "Ana", 45 * 60_000]]);
});
