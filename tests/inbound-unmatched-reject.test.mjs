import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-inbound-unmatched-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: {
		incoming: join(root, "src/lib/email/incoming.ts"),
		inbound: join(root, "src/lib/email/inbound.ts"),
		inboundAttachments: join(root, "src/lib/email/inbound-attachments.ts"),
		intake: join(root, "src/lib/email/intake.ts"),
		database: join(root, "server/runtime/sqlite-database.ts"),
		migrate: join(root, "server/runtime/migrate.ts"),
	},
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	tsconfig: join(root, "tsconfig.json"),
	external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "postal-mime", "cloudflare:workers", "agents", "agents/*"],
	logLevel: "silent",
});

const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const { resolveIncomingMail } = await load("incoming");
const { processInboundMessage } = await load("inbound");
const { parseAndCheckInboundAttachments } = await load("inboundAttachments");
const { intakeIncomingMail } = await load("intake");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

async function fixture(t) {
	const database = new SqliteDatabase(join(outDir, `${crypto.randomUUID()}.sqlite`));
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u1', 'suporte@example.com', 'Suporte', 'x', 1)").run();
	database.db.prepare("INSERT INTO domains (id, user_id, hostname, zone_id, status, created_at) VALUES ('d1', 'u1', 'example.com', 'zone', 'active', 1)").run();
	database.db.prepare("INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES ('mb1', 'u1', 'd1', 'suporte', 1)").run();
	return { database };
}

test("unmatched recipients return unmatched instead of silently queuing, while DB failures stay null", async (t) => {
	const { database } = await fixture(t);
	const stored = [];
	const queued = [];
	const rejected = [];
	const env = {
		DB: database,
		BUCKET: { put: async (key) => stored.push(key) },
		INBOUND_QUEUE: { send: async (msg) => queued.push(msg) },
	};

	assert.deepEqual(
		await resolveIncomingMail(env, "sender@external.test", "unknown@example.com"),
		{ action: "unmatched" },
	);
	assert.equal(
		(await resolveIncomingMail(env, "sender@external.test", "suporte@example.com"))?.action,
		"store",
	);

	const result = await intakeIncomingMail(
		env,
		{ from: "sender@external.test", to: "unknown@example.com", raw: new TextEncoder().encode("raw").buffer, headers: {} },
		{ reject: async (reason) => { rejected.push(reason); } },
	);
	assert.deepEqual(result, { action: "reject", reason: "Mailbox unavailable" });
	assert.deepEqual(rejected, ["Mailbox unavailable"]);
	assert.deepEqual(stored, []);
	assert.deepEqual(queued, []);

	// A database outage must return null rather than permanently rejecting mail.
	t.mock.method(console, "error", () => {});
	const brokenEnv = { DB: { prepare() { throw new Error("db unavailable"); } } };
	assert.equal(await resolveIncomingMail(brokenEnv, "sender@external.test", "suporte@example.com"), null);
});

test("inline inbound fast-path delivers without re-reading R2 and schedules post-delivery via waitUntil", async (t) => {
	const { database } = await fixture(t);
	const bucketGetKeys = [];
	const deferred = [];
	const notified = [];
	const env = {
		DB: database,
		BUCKET: {
			get: async (key) => { bucketGetKeys.push(key); return null; },
			put: async () => {},
			delete: async () => {},
		},
		REALTIME: {
			getByName: () => ({
				fetch: async (_url, init) => {
					notified.push(JSON.parse(init.body));
					return new Response(null, { status: 204 });
				},
			}),
		},
	};
	const raw = new TextEncoder().encode("From: External <sender@external.test>\r\nTo: suporte@example.com\r\nSubject: Fast\r\n\r\nHello").buffer;
	const decision = await resolveIncomingMail(env, "sender@external.test", "suporte@example.com");
	const { parsed, rejectReason } = await parseAndCheckInboundAttachments(raw);
	assert.equal(rejectReason, null);
	assert.ok(parsed);
	await processInboundMessage(
		env,
		{ from: "sender@external.test", to: "suporte@example.com", rawR2Key: "inbound/fast-1.eml", headers: {} },
		{
			prefetchedRaw: raw,
			prefetchedParsed: parsed,
			preResolvedDecision: decision,
			waitUntil: (promise) => deferred.push(promise),
		},
	);
	try {
		assert.equal(bucketGetKeys.includes("inbound/fast-1.eml"), false, "inline fast-path skips redundant raw R2 get");
		assert.equal(notified.length, 1, "realtime WebSocket notification runs before post-delivery work");
		assert.equal(notified[0].type, "new_message");
		assert.equal(deferred.length, 1, "post-delivery work is handed to waitUntil");
	} finally {
		await Promise.allSettled(deferred);
	}
	const rows = database.db.prepare("SELECT subject, status FROM messages").all();
	assert.deepEqual(rows.map((row) => ({ ...row })), [{ subject: "Fast", status: "received" }]);
});
