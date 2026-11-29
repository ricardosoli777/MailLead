import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-support-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	stdin: { contents: 'export * from "./src/lib/support/search.ts"; export * from "./src/lib/support/articles.ts";', resolveDir: root, loader: "ts" },
	outfile: join(outDir, "support.mjs"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent",
});
const support = await import(pathToFileURL(join(outDir, "support.mjs")).href);
const owner = { isPrimaryAdmin: true };

test("questions in everyday words find the right place", () => {
	const cases = [
		["onde fica o marketing?", "marketing"],
		["como crio uma pasta", "folders"],
		["quero trocar minha senha", "password"],
		["como faço um funil automático", "mk-funnel"],
		["onde vejo meus leads", "mk-contacts"],
		["como coloco minha assinatura", "signature"],
		["tema escuro", "theme"],
		["como marco minhas férias na agenda", "time-off"],
		["apaguei um email sem querer, como recupero", "trash"],
		["como colocar o agendamento no meu site", "booking-embed"],
		["onde coloco a chave da IA", "mk-ai"],
		["quero perguntar o CPF no agendamento", "booking-form"],
		["como criar um novo endereço de email", "mailboxes"],
		["como conectar o whatsapp", "mk-whatsapp"],
		["como conectar o google agenda pelo botao", "connect-google"],
		["configurar aplicativo google client id secret", "setup-google"],
		["como conectar outlook e teams", "connect-outlook"],
		["como conectar zoom", "connect-zoom"],
		["conectar agenda privada caldav", "connect-caldav"],
		["link de assinatura ICS", "connect-ics"],
		["onde está o drive", "drive"],
		["como enviar uma campanha", "mk-campaign"],
	];
	for (const [question, id] of cases) {
		const found = support.searchSupport(question, owner).map((article) => article.id);
		assert.ok(found.includes(id), `${question}: ${found.join(", ") || "nothing"}`);
	}
	assert.deepEqual(support.searchSupport("xyzzy qwerty", owner), []);
});

test("screens a person does not have are not offered", () => {
	assert.deepEqual(support.searchSupport("onde fica o marketing", {}).filter((article) => article.area === "Marketing"), []);
	assert.ok(!support.supportGuide({}).includes("/marketing"));
	assert.ok(support.searchSupport("adicionar domínio", { canManageDomains: true }).some((article) => article.id === "domains"));
});

test("the balloon stays off the public pages", () => {
	const bubble = readFileSync(join(root, "src/components/support/support-bubble.tsx"), "utf8");
	const screens = bubble.match(/APP_SCREENS = new Set\("([^"]+)"/)[1].split(" ");
	for (const open of ["", "book", "c", "embed", "d", "login", "register", "reset-password", "forgot-password", "setup"]) assert.ok(!screens.includes(open), open);
	for (const article of support.SUPPORT_ARTICLES) assert.ok(screens.includes(article.href.split("/")[1]), article.href);
});

test("every article has its own id and opens a screen that exists", () => {
	const ids = support.SUPPORT_ARTICLES.map((article) => article.id);
	assert.equal(new Set(ids).size, ids.length);
	const sections = readFileSync(join(root, "src/components/marketing/marketing-sections.ts"), "utf8");
	const groups = ["(admin)", "(calendar)", "(dashboard)", "(drive)", "(marketing)", "(settings)"];
	for (const article of support.SUPPORT_ARTICLES) {
		const [first, second] = article.href.slice(1).split("/");
		const path = first === "marketing" ? ["marketing"] : [first, ...(second ? [second] : [])];
		assert.ok(groups.some((group) => existsSync(join(root, "src/app", group, ...path))), article.href);
		if (first === "marketing" && second) assert.ok(sections.includes(`id: "${second}"`), article.href);
	}
});
