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
