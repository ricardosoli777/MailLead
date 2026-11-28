import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-confirmation-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({ entryPoints: [join(root, "src/lib/marketing/confirmation-utils.ts")], outfile: join(outDir, "c.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", alias: { "@": join(root, "src") } });
const confirmation = await import(pathToFileURL(join(outDir, "c.mjs")).href);

test("the owner's words are used, escaped, and the link and the way out stay", () => {
	const custom = confirmation.readConfirmationInput({ subject: "Oi\nde {remetente}", message: "Você pediu: {origem}\n\n<script>1</script>", button: "Quero" });
	const mail = confirmation.confirmationMessage("Ana", "agendamento X", "https://a.example/k/t", custom);
	assert.equal(mail.subject, "Oi de Ana");
	assert.ok(mail.html.includes("agendamento X") && mail.html.includes("&lt;script&gt;") && !mail.html.includes("<script>"));
	for (const part of [mail.html, mail.text]) assert.ok(part.includes("https://a.example/k/t") && part.includes(confirmation.CONFIRMATION_IGNORE));
});

test("empty fields use the standard words", () => {
	assert.deepEqual(confirmation.readConfirmationInput({ subject: "  ", message: "" }), confirmation.DEFAULT_CONFIRMATION_TEXT);
	assert.deepEqual(confirmation.readConfirmationInput(null), confirmation.DEFAULT_CONFIRMATION_TEXT);
});

test("only approved text is sent: the item's, then the list's, then the general one", async () => {
	const { readdirSync, readFileSync } = await import("node:fs");
	const { DatabaseSync } = await import("node:sqlite");
	await build({ entryPoints: [join(root, "src/lib/marketing/confirmation.ts")], outfile: join(outDir, "s.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", alias: { "@": join(root, "src") } });
	const store = await import(pathToFileURL(join(outDir, "s.mjs")).href);
	const sqlite = new DatabaseSync(":memory:");
	for (const file of readdirSync(join(root, "drizzle-marketing")).sort()) sqlite.exec(readFileSync(join(root, "drizzle-marketing", file), "utf8"));
	const statement = (sql, values = []) => ({ bind: (...bound) => statement(sql, bound), all: async () => ({ results: sqlite.prepare(sql).all(...values) }), first: async () => sqlite.prepare(sql).get(...values) ?? null, run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }) });
	const db = { prepare: (sql) => statement(sql) };
	const refs = [["booking", "b1"], ["list", "l1"]];
	const subject = async () => (await store.resolveConfirmationText(db, refs)).subject;
	const text = (value) => ({ subject: value, message: "m", button: "b" });
	assert.equal(await subject(), confirmation.DEFAULT_CONFIRMATION_TEXT.subject);
	await store.writeEntry(db, "booking", "b1", { name: "Conversa", about: "", draft: text("rascunho"), approved: null });
	assert.equal(await subject(), confirmation.DEFAULT_CONFIRMATION_TEXT.subject);
	await store.writeEntry(db, "list", "l1", { name: "L", about: "", draft: null, approved: text("da lista") });
	assert.equal(await subject(), "da lista");
	await store.writeEntry(db, "booking", "b1", { name: "Conversa", about: "", draft: null, approved: text("da reunião") });
	assert.equal(await subject(), "da reunião");
	assert.deepEqual((await store.listConfirmationItems(db)).map((item) => item.kind), ["booking"]);
});

test("AI text that asks for secrets or carries a link is refused", () => {
	for (const message of ["Informe sua senha", "Acesse https://x.example", "Confirme seus dados de acesso"]) assert.ok(confirmation.unsafeConfirmation({ subject: "a", message, button: "b" }), message);
	assert.ok(!confirmation.unsafeConfirmation(confirmation.DEFAULT_CONFIRMATION_TEXT));
});
