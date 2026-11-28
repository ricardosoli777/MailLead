import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "maillead-embed-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

async function bundle(entry, outfile) {
	await build({ entryPoints: [join(root, entry)], outfile: join(outDir, outfile), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", alias: { "@": join(root, "src") } });
	return import(pathToFileURL(join(outDir, outfile)).href);
}

const { allowEmbedding } = await bundle("src/lib/security/embed.ts", "embed.mjs");
const { getSecurityHeaders } = await bundle("src/lib/security/headers.ts", "headers.mjs");
const { bookingEmbedCode } = await bundle("src/lib/booking/embed-utils.ts", "snippet.mjs");

const page = (status = 200) => new Response("<html></html>", { status, headers: [["Content-Type", "text/html; charset=utf-8"], ...getSecurityHeaders().map(({ key, value }) => [key, value])] });

test("only the pages under /embed/ may be framed by other sites (R17)", () => {
	const open = allowEmbedding("/embed/ana/conversa", page());
	assert.equal(open.headers.get("X-Frame-Options"), null);
	assert.match(open.headers.get("Content-Security-Policy"), /frame-ancestors \*/);
	assert.match(open.headers.get("Content-Security-Policy"), /object-src 'none'/);
	for (const path of ["/", "/inbox", "/c/ana", "/embed", "/embedded/ana", "/api/booking"]) {
		const closed = allowEmbedding(path, page());
		assert.equal(closed.headers.get("X-Frame-Options"), "SAMEORIGIN", path);
		assert.match(closed.headers.get("Content-Security-Policy"), /frame-ancestors 'self'/, path);
	}
	for (const path of ["/embed/..%2finbox", "/embed/ana%2f..%2finbox", "/embed/%2e%2e", "/embed/..", "/embed/ana/conversa/extra", "/embed//inbox", "/embed/ana\\inbox"]) {
		assert.equal(allowEmbedding(path, page()).headers.get("X-Frame-Options"), "SAMEORIGIN", path);
	}
	for (const path of ["/embed/ana.silva%2Bx", "/embed/ana/", "/embed/ana_b/30-min"]) assert.equal(allowEmbedding(path, page()).headers.get("X-Frame-Options"), null, path);
	assert.equal(allowEmbedding("/embed/ana", page(404)).headers.get("X-Frame-Options"), "SAMEORIGIN");
});

test("the code to paste points at the embeddable page and fits its own frame", () => {
	const code = bookingEmbedCode("https://mail.example.com", "ana", "conversa");
	assert.match(code, /src="https:\/\/mail\.example\.com\/embed\/ana\/conversa"/);
	assert.match(code, /id="maillead-ana-conversa"/);
	assert.match(code, /event\.source === frame\.contentWindow/);
	assert.match(code, /event\.origin === "https:\/\/mail\.example\.com"/);
	assert.match(bookingEmbedCode("https://mail.example.com", "ana"), /\/embed\/ana"/);
});
