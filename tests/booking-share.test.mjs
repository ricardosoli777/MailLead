import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-booking-share-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export * from "./src/lib/booking/invites.ts";
			export * from "./src/lib/booking/embed-utils.ts";
		`,
		resolveDir: root,
		sourcefile: "booking-share-entry.ts",
	},
	outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent",
});
const share = await import(pathToFileURL(join(directory, "entry.mjs")).href);

test("a single-use link books once, for its own type, and is not stored readable", async (t) => {
	const database = new share.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await share.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('host', 'host@example.com', 'hash', 'Host', 1)");
	const db = share.getDb({ DB: database });
	const token = await share.createInvite(db, "book_1", "host");
	assert.match(token, /^[A-Za-z0-9_-]{32}$/);
	assert.ok(!JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all()).includes(token));
	assert.equal(await share.inviteUsable(db, "book_1", token), true);
	assert.equal(await share.inviteUsable(db, "book_2", token), false);
	assert.equal(await share.inviteUsable(db, "book_1", "x".repeat(32)), false);
	assert.equal(await share.claimInvite(db, "book_1", token), true);
	assert.equal(await share.claimInvite(db, "book_1", token), false);
	assert.equal(await share.inviteUsable(db, "book_1", token), false);
	assert.equal(await share.releaseInvite(db, "book_1", token), true);
	assert.equal(await share.inviteUsable(db, "book_1", token), true);
	// An expired link opens nothing and cannot be claimed.
	const lasting = await share.createInvite(db, "book_1", "host", 1);
	assert.equal(await share.inviteUsable(db, "book_1", lasting), true);
	database.db.exec("UPDATE booking_rules SET value = json_set(value, '$.expires', 1000) WHERE value LIKE '%expires%'");
	assert.equal(await share.inviteUsable(db, "book_1", lasting), false);
	assert.equal(await share.claimInvite(db, "book_1", lasting), false);
	// A link stored before expiry existed keeps working.
	assert.equal(await share.inviteUsable(db, "book_1", token), true);
});

test("site buttons open the embed page and escape the label", () => {
	for (const variant of ["button", "floating"]) {
		const code = share.bookingEmbedCode("https://a.example", "ana", "papo", variant, '<img src=x onerror=1>');
		assert.ok(code.includes('src="https://a.example/embed/ana/papo"'));
		assert.ok(code.includes('loading="lazy"'));
		assert.ok(!code.includes("<img"));
		assert.equal(code.includes("position:fixed"), variant === "floating");
	}
	assert.equal(share.signatureLink('https://a.example/c/ana?x="1"', "A & B"), '<a href="https://a.example/c/ana?x=&quot;1&quot;">A &amp; B</a>');
});
