import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "booking-tracking-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { readTracking, safeToTrack } from "./src/lib/booking/tracking-utils.ts";
export { allowTracking } from "./src/lib/security/tracking.ts";
export { startTracking, stopTracking, trackBooking } from "./src/lib/booking/tracking-client.ts";
export { getSecurityHeaders } from "./src/lib/security/headers.ts";
`, resolveDir: root, loader: "ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent" });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

test("only identifiers are accepted, never markup or script", () => {
	assert.deepEqual(lib.readTracking({ ga4: " g-abc123def4 ", metaPixel: "1234567890123456" }), { ga4: "G-ABC123DEF4", metaPixel: "1234567890123456" });
	assert.deepEqual(lib.readTracking({}), { ga4: "", metaPixel: "" });
	for (const bad of [{ ga4: "<script>" }, { ga4: "GTM-ABC1234" }, { metaPixel: "123');alert(1)//" }]) assert.equal(lib.readTracking(bad), null);
});

test("an address carrying an invite or any unknown value is not reported", () => {
	assert.equal(lib.safeToTrack("?date=2030-03-04&slot=x&timeZone=UTC&utm_source=a"), true);
	assert.equal(lib.safeToTrack(""), true);
	assert.equal(lib.safeToTrack("?convite=segredo"), false);
	assert.equal(lib.safeToTrack("?date=2030-03-04&token=abc"), false);
});

test("the policy opens for the public booking pages and nowhere else", () => {
	const headers = { ...Object.fromEntries(lib.getSecurityHeaders().map((item) => [item.key, item.value])), "Content-Type": "text/html" };
	const policy = (path) => lib.allowTracking(path, new Response("", { headers })).headers.get("Content-Security-Policy");
	for (const path of ["/c/rica", "/c/rica/consulta", "/book/usr_1", "/book/usr_1/bkt_1"]) {
		assert.match(policy(path), /script-src [^;]*https:\/\/connect\.facebook\.net/);
		assert.match(policy(path), /connect-src [^;]*google-analytics/);
		assert.match(policy(path), /frame-ancestors 'self'/);
	}
	for (const path of ["/book/manage/secret", "/inbox", "/login", "/embed/rica", "/calendar/settings", "/poll/x", "/api/public/booking", "/c/rica/consulta/extra"]) {
		assert.equal(policy(path), headers["Content-Security-Policy"], path);
	}
});

test("nothing is added to the page before consent, and the trackers get no automatic form reading", (t) => {
	const scripts = [];
	const written = [];
	globalThis.document = { createElement: () => ({}), head: { appendChild: (script) => scripts.push(script.src) }, get cookie() { return "_ga=1; _fbp=2; ep_session=keep"; }, set cookie(value) { written.push(value); } };
	globalThis.window = { location: { hostname: "mail.example.com.br" } };
	t.after(() => { delete globalThis.document; delete globalThis.window; });
	assert.equal(lib.trackBooking(), false);
	assert.deepEqual(scripts, []);
	lib.startTracking({ ga4: "G-ABC123DEF4", metaPixel: "1234567890" });
	assert.equal(scripts.length, 2);
	assert.deepEqual(window.fbq.queue.slice(0, 2), [["set", "autoConfig", false, "1234567890"], ["init", "1234567890"]]);
	assert.equal(window.fbq.disablePushState, true);
	assert.equal(lib.trackBooking(), true);
	lib.stopTracking({ ga4: "G-ABC123DEF4", metaPixel: "1234567890" });
	assert.equal(window["ga-disable-G-ABC123DEF4"], true);
	assert.ok(written.some((cookie) => cookie.startsWith("_fbp=;") && cookie.includes("domain=.example.com.br")));
	assert.ok(!written.some((cookie) => cookie.startsWith("ep_session")));
});
