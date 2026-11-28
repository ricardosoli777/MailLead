import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-alert-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({ entryPoints: [join(root, "src/lib/marketing/lead-alert.ts")], outfile: join(outDir, "a.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", alias: { "@": join(root, "src") } });
const alert = await import(pathToFileURL(join(outDir, "a.mjs")).href);

function database() {
	const sqlite = new DatabaseSync(":memory:");
	for (const file of readdirSync(join(root, "drizzle-marketing")).sort()) sqlite.exec(readFileSync(join(root, "drizzle-marketing", file), "utf8"));
	const statement = (sql, values = []) => ({ bind: (...bound) => statement(sql, bound), first: async () => sqlite.prepare(sql).get(...values) ?? null, run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }) });
	return { sqlite, prepare: (sql) => statement(sql) };
}

const lead = { origin: "Formulário: Dicas", name: "Ana\nwww.golpe.example https://x.example/a", email: "ana@example.com", phone: "11 98888-7777<script>" };
function channels(sent) {
	return { push: async (title, body) => sent.push(["push", title, body]), whatsapp: async (phone, text) => sent.push(["whatsapp", phone, text]) };
}

test("a stranger's links and line breaks never reach the owner, and the push leaves out the e-mail", () => {
	const text = alert.leadAlertText(lead);
	assert.doesNotMatch(text.whatsapp, /golpe|x\.example|script/);
	assert.match(text.whatsapp, /Nome: Ana \[link\] \[link\]\nE-mail: ana@example\.com\nTelefone: 11 98888-7777/);
	assert.doesNotMatch(text.body, /ana@example/);
});

test("only the chosen channels are used, and a day has a cap", async () => {
	const db = database();
	const sent = [];
	await alert.notifyNewLead(db, lead, channels(sent));
	assert.deepEqual(sent.map((item) => item[0]), ["push"]);
	db.sqlite.prepare("INSERT INTO marketing_settings (key, value) VALUES ('lead_alert', ?)").run(JSON.stringify({ push: false, whatsapp: true, phone: "5511999999999" }));
	sent.length = 0;
	for (let index = 0; index < alert.LEAD_ALERT_DAILY_CAP + 5; index++) await alert.notifyNewLead(db, lead, channels(sent), Date.UTC(2030, 0, 1));
	assert.equal(sent.length, alert.LEAD_ALERT_DAILY_CAP);
	assert.equal(sent[0][1], "5511999999999");
	sent.length = 0;
	await alert.notifyNewLead(db, lead, channels(sent), Date.UTC(2030, 0, 2));
	assert.equal(sent.length, 1);
	assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM marketing_settings WHERE key LIKE 'lead_alert_count:%'").get().n, 1);
});

test("one channel failing does not stop the other", async () => {
	const db = database();
	db.sqlite.prepare("INSERT INTO marketing_settings (key, value) VALUES ('lead_alert', ?)").run(JSON.stringify({ push: true, whatsapp: true, phone: "5511999999999" }));
	const sent = [];
	const original = console.error;
	console.error = () => {};
	await alert.notifyNewLead(db, lead, { ...channels(sent), push: async () => { throw new Error("sem aparelho"); } });
	console.error = original;
	assert.deepEqual(sent.map((item) => item[0]), ["whatsapp"]);
});

test("the number is checked before it is saved", () => {
	assert.equal(alert.readLeadAlertInput({ whatsapp: true, phone: "11 99999-9999" }).phone, "5511999999999");
	assert.ok(alert.readLeadAlertInput({ whatsapp: true, phone: "" }).error);
	assert.ok(alert.readLeadAlertInput({ phone: "123" }).error);
});
