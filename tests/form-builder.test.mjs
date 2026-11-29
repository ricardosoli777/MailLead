import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-forms-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	stdin: { contents: 'export * from "./src/lib/forms/fields.ts"; export * from "./src/lib/forms/countries.ts"; export * from "./src/lib/forms/html.ts";', resolveDir: root, loader: "ts" },
	outfile: join(outDir, "forms.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent",
});
const forms = await import(pathToFileURL(join(outDir, "forms.mjs")).href);

const field = (type, label = type, extra = {}) => ({ key: label.toLowerCase(), label, required: false, type, ...extra });
const read = (type, value, extra) => forms.readAnswers([field(type, "x", extra)], { x: value });
const kept = (type, value, extra) => read(type, value, extra).values?.x;

test("a phone is locked to +55 unless the field takes any country", () => {
	assert.equal(forms.readDialPhone("(11) 99999-9999"), "5511999999999");
	assert.equal(forms.readDialPhone("+55 11 99999-9999"), "5511999999999");
	assert.equal(forms.readDialPhone("+1 415 555 0100"), null);
	assert.equal(forms.readDialPhone("+1 415 555 0100", true), "14155550100");
	assert.equal(forms.readDialPhone("+55 99999-9999"), null, "no area code");
	assert.equal(forms.readDialPhone("abc 11999999999"), null);
	assert.equal(forms.joinDialPhone("351", "912 345 678"), "+351 912 345 678");
	assert.equal(forms.countryChoices("pt-BR")[0].iso, "BR");
	assert.ok(forms.countryChoices("pt-BR").length > 230);
});

test("documents, links and dates are checked before they are kept", () => {
	assert.equal(kept("cpf", "52998224725"), "529.982.247-25");
	assert.equal(read("cpf", "52998224724").ok, false);
	assert.equal(read("cpf", "11111111111").ok, false);
	assert.equal(kept("cnpj", "11.222.333/0001-81"), "11.222.333/0001-81");
	assert.equal(kept("cnpj", "12ABC34501DE35"), "12.ABC.345/01DE-35");
	assert.equal(read("cnpj", "11222333000180").ok, false);
	assert.equal(kept("url", "exemplo.com.br"), "https://exemplo.com.br");
	for (const bad of ["javascript:alert(1)", "data:text/html,x"]) assert.equal(read("url", bad).ok, false, bad);
	assert.equal(kept("date", "2030-02-28"), "28/02/2030");
	assert.equal(read("date", "2030-02-30").ok, false);
	assert.equal(kept("money", "1.500,50"), "R$ 1.500,50");
	assert.equal(kept("instagram", "https://instagram.com/rica_1/"), "@rica_1");
	assert.equal(kept("text", "a\r\nb"), "a b");
});

test("choices only take what the owner wrote, and unknown keys are ignored", () => {
	const options = { options: ["A", "B"] };
	assert.equal(kept("select", "A", options), "A");
	assert.equal(read("radio", "C", options).ok, false);
	assert.equal(kept("checkboxes", ["B", "A"], options), "A, B");
	assert.equal(read("checkboxes", ["A", "C"], options).ok, false);
	assert.deepEqual(forms.readAnswers([field("text", "a")], { a: "1", other: "2" }), { ok: true, values: { a: "1" } });
	assert.deepEqual(forms.readAnswers([field("accept", "ok", { required: true })], {}), { ok: false, field: "ok", problem: "missing" });
});

test("a full address needs street, number, city and state", () => {
	const parts = ["01310-100", "Av. Paulista", "1000", "", "12", "B", "Bela Vista", "São Paulo", "SP"];
	assert.equal(kept("address", parts), "Av. Paulista, 1000, Sala 12, Bloco B, Bela Vista, São Paulo - SP, CEP 01310-100");
	assert.equal(read("address", ["", "Rua A", "", "", "", "", "", "Recife", "PE"]).ok, false);
	assert.deepEqual(read("address", Array(9).fill("")), { ok: true, values: {} });
	assert.equal(forms.isFullName("Ana Souza"), true);
	assert.equal(forms.isFullName("Ana"), false);
});

test("a definition drops reserved, repeated and empty-choice fields", () => {
	const fields = forms.readFields([{ label: "E-mail" }, { label: "Cidade" }, { label: "cidade" }, { label: "Plano", type: "select", options: [" ", ""] }, { label: "x", type: "nonsense" }, { label: "Fone", type: "phone", anyCountry: true }]);
	assert.deepEqual(fields, [{ key: "cidade", label: "Cidade", required: false }, { key: "x", label: "x", required: false }, { key: "fone", label: "Fone", required: false, type: "phone", anyCountry: true }]);
	assert.equal(forms.readFields(Array.from({ length: 40 }, (_, index) => ({ label: `c${index}` }))).length, forms.MAX_FIELDS);
});

test("the HTML form escapes the owner's and the visitor's text and posts back what is read", () => {
	const hostile = '"><script>1</script>';
	for (const type of forms.FIELD_TYPES) {
		const html = forms.fieldHtml(field(type, hostile, { options: [hostile], help: hostile }), { [hostile.toLowerCase()]: hostile });
		assert.ok(!html.includes("<script>"), type);
	}
	const fields = [field("checkboxes", "c", { options: ["A", "B"] }), field("phone", "p")];
	const posted = new URLSearchParams([["campo.c", "A"], ["campo.c", "B"], ["ddi.p", "55"], ["campo.p", "11 99999-9999"]]);
	assert.deepEqual(forms.readAnswers(fields, forms.readPosted(fields, posted)), { ok: true, values: { c: "A, B", p: "+5511999999999" } });
	assert.ok(forms.fieldHtml(field("phone", "p")).includes('value="55"'));
	assert.ok(!forms.fieldHtml(field("phone", "p")).includes("<select"));
});
