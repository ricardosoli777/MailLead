import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "calendar-landing-fixture-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export { getDb } from "./src/db/index.ts";
export { renderToStaticMarkup } from "react-dom/server";
export { createElement } from "react";
export { BookingLandingView } from "./src/components/booking/landing-page.tsx";
export * from "./src/lib/booking/landing.ts";
export * from "./src/lib/booking/landing-utils.ts";
export * as pageApi from "./src/app/api/booking/page/route.ts";
export { GET as publicList } from "./src/app/api/public/booking/route.ts";
export { saveBookingRules } from "./src/lib/booking/rules.ts";
export { setTestEnv } from "@/lib/cloudflare";
`, resolveDir: root }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent", plugins: [{ name: "form-fixture", setup(builder) {
	builder.onResolve({ filter: /^(@\/lib\/cloudflare|@\/lib\/auth\/cookies|next\/server)$/ }, args => ({ path: args.path, namespace: "fixture" }));
	builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents: path === "@/lib/cloudflare" ? "let env; export function setTestEnv(value){env=value;} export function getEnv(){return env;}" : path === "@/lib/auth/cookies" ? "export async function getCurrentUser(env){return env.testUser??null;}" : "export const NextResponse={json:(value,init)=>Response.json(value,init)};", loader: "js" }));
} }] });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:"); t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id,email,password_hash,name,booking_username,created_at) VALUES ('owner','owner@example.com','hash','Owner','owner',1),('other','other@example.com','hash','Other','other',1)");
	for (const [id, user] of [["meeting1", "owner"], ["meeting2", "owner"], ["meeting3", "other"]]) database.db.prepare("INSERT INTO booking_events (id,user_id,name,slug,duration_minutes,created_at,updated_at) VALUES (?,?,?,?,30,1,1)").run(id, user, id, id);
	const env = { DB: database }, db = lib.getDb(env); lib.setTestEnv(env);
	return { env, db, database };
}
const request = (action, extra = {}, origin = "https://mail.example.com") => new Request("https://mail.example.com/api/booking/page", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });

test("drafts stay private; publishing is explicit; editing a draft leaves the last published version unchanged", async t => {
	const { db } = await fixture(t);
	const page = lib.defaultLandingPage("Owner");
	assert.equal(await lib.publicLandingPage(db, "owner"), null);
	const a = await lib.saveLandingDraft(db, "owner", page, null);
	assert.equal(await lib.publicLandingPage(db, "owner"), null);
	await lib.publishLandingDraft(db, "owner", a.revision);
	assert.deepEqual(await lib.publicLandingPage(db, "owner"), page);
	const revised = structuredClone(page); revised.sections[0].title = "Revised draft";
	const b = await lib.saveLandingDraft(db, "owner", revised, a.revision);
	assert.equal((await lib.publicLandingPage(db, "owner")).sections[0].title, page.sections[0].title);
	await assert.rejects(() => lib.publishLandingDraft(db, "owner", a.revision), lib.LandingConflictError);
	await lib.publishLandingDraft(db, "owner", b.revision);
	assert.equal((await lib.publicLandingPage(db, "owner")).sections[0].title, "Revised draft");
	assert.equal(await lib.publicLandingPage(db, "other"), null);
	await lib.unpublishLandingPage(db, "owner");
	assert.equal(await lib.publicLandingPage(db, "owner"), null);
	assert.equal((await lib.landingEditorData(db, { id: "owner", name: "Owner" }, "owner")).draft.sections[0].title, "Revised draft");
});

test("two tabs cannot overwrite the same draft revision", async t => {
	const { db } = await fixture(t);
	const page = lib.defaultLandingPage();
	const a = await lib.saveLandingDraft(db, "owner", page, null);
	const results = await Promise.allSettled([lib.saveLandingDraft(db, "owner", { ...page, ctaLabel: "A" }, a.revision), lib.saveLandingDraft(db, "owner", { ...page, ctaLabel: "B" }, a.revision)]);
	assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
	assert.equal(results.filter(result => result.status === "rejected").length, 1);
});

test("sections preserve scheduling and reject duplicate IDs, active content URLs, missing image alternatives and invalid selections", () => {
	const page = lib.defaultLandingPage();
	assert.deepEqual(lib.readLandingPage(page), page);
	assert.throws(() => lib.readLandingPage({ ...page, sections: [page.sections[0]] }));
	assert.throws(() => lib.readLandingPage({ ...page, sections: [page.sections[1], page.sections[0]] }));
	assert.throws(() => lib.readLandingPage({ ...page, sections: [page.sections[0], { ...page.sections[1], id: "intro" }] }));
	assert.throws(() => lib.readLandingPage({ ...page, meetingIds: [] }));
	assert.throws(() => lib.readLandingPage({ ...page, accent: "red;display:none" }));
	for (const imageUrl of ["javascript:alert(1)", "data:image/svg+xml,x", "http://example.com/image.jpg", "https://user:pass@example.com/a.jpg"]) assert.throws(() => lib.readLandingPage({ ...page, sections: [{ ...page.sections[0], imageUrl, imageAlt: "Photo" }, page.sections[1]] }));
	assert.throws(() => lib.readLandingPage({ ...page, sections: [{ ...page.sections[0], imageUrl: "https://example.com/image.jpg" }, page.sections[1]] }));
	assert.equal(lib.readLandingPage({ ...page, sections: [{ ...page.sections[0], title: "<script>alert(1)</script>" }, page.sections[1]] }).sections[0].title, "<script>alert(1)</script>", "content stays plain text for React to escape");
});

test("accent labels meet normal-text contrast across representative colors", () => {
	const luminance = color => { const rgb = color.slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4); return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722; };
	for (const accent of ["#ffffff", "#000000", "#2563eb", "#ff0000", "#00ff00", "#808080", "#777777", "#ffff00"]) {
		const a = luminance(accent), b = luminance(lib.landingButtonText(accent));
		assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, accent);
	}
});

test("the public and preview renderer escapes text, keeps scheduling links and renders accessible FAQ", () => {
	const page = lib.defaultLandingPage();
	page.sections[0].title = "<script>alert(1)</script>";
	page.sections.push({ ...lib.newLandingSection("faq", "faq"), items: [{ title: "How?", body: "Choose a time." }] });
	page.sections.push({ ...lib.newLandingSection("text", "hidden"), title: "Hidden secret draft", enabled: false });
	const events = [{ id: "a", slug: "conversation", name: "Conversation", description: "A meeting", durationMinutes: 30, location: "Online" }];
	const render = preview => lib.renderToStaticMarkup(lib.createElement(lib.BookingLandingView, { page, events, basePath: "/c/owner", preview }));
	const html = render(false);
	assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
	assert.ok(!html.includes("<script>"));
	assert.ok(!html.includes("Hidden secret draft"));
	assert.ok(html.includes('href="/c/owner/conversation"'));
	assert.ok(html.includes('href="#meeting-options"'));
	assert.ok(html.includes("<summary"));
	assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
	const embed = lib.renderToStaticMarkup(lib.createElement(lib.BookingLandingView, { page, events, basePath: "/embed/owner", fillViewport: false }));
	assert.ok(!embed.includes("min-h-dvh"), "auto-height embeds must not grow by one viewport on every resize");
	assert.ok(!render(true).includes('href="/c/owner/conversation"'), "preview never navigates into a real reservation");
});

test("page API enforces session, calendar access, same origin and private/foreign meeting validation", async t => {
	const { db, env } = await fixture(t);
	assert.equal((await lib.pageApi.GET(new Request("https://mail.example.com/api/booking/page"))).status, 401);
	env.testUser = { id: "owner", email: "owner@example.com", name: "Owner", calendarEnabled: false };
	assert.equal((await lib.pageApi.POST(request("save", { page: lib.defaultLandingPage(), revision: null }))).status, 403);
	env.testUser.calendarEnabled = true;
	assert.equal((await lib.pageApi.POST(request("save", { page: lib.defaultLandingPage(), revision: null }, "https://other.example.com"))).status, 403);
	const page = { ...lib.defaultLandingPage(), meetingIds: ["meeting3"] };
	const saved = await (await lib.pageApi.POST(request("save", { page, revision: null }))).json();
	assert.equal((await lib.pageApi.POST(request("publish", { revision: saved.revision }))).status, 400, "foreign meeting is refused");
	const b = await (await lib.pageApi.POST(request("save", { page: { ...page, meetingIds: ["meeting2"] }, revision: saved.revision }))).json();
	await lib.saveBookingRules(db, "meeting2", "owner", { inviteOnly: 1 });
	assert.equal((await lib.pageApi.POST(request("publish", { revision: b.revision }))).status, 400, "private meeting is refused");
	const c = await (await lib.pageApi.POST(request("save", { page: { ...page, meetingIds: ["meeting1"] }, revision: b.revision }))).json();
	assert.equal((await lib.pageApi.POST(request("publish", { revision: c.revision }))).status, 200);
	const publicData = await (await lib.publicList(new Request("https://mail.example.com/api/public/booking?username=owner"))).json();
	assert.equal(publicData.page.sections[0].title, page.sections[0].title);
	assert.deepEqual(publicData.events.map(event => event.id), ["meeting1"]);
	assert.equal(publicData.revision, undefined, "draft metadata stays private");
	assert.equal((await lib.pageApi.POST(request("unpublish", { publishedRevision: "stale" }))).status, 409);
	assert.equal((await lib.pageApi.POST(request("unpublish", { publishedRevision: c.revision }))).status, 200);
	assert.equal((await (await lib.publicList(new Request("https://mail.example.com/api/public/booking?username=owner"))).json()).page, null);
});
