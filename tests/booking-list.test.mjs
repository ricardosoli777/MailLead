import assert from "node:assert/strict";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = await build({ entryPoints: [join(root, "src/lib/booking/list-utils.ts")], bundle: true, format: "esm", write: false, logLevel: "silent" });
const { filterBookings, bookingsInView, bookedTypes, viewOf } = await import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString("base64")}`);

const NOW = Date.parse("2026-12-10T12:00:00Z");
const item = (id, day, extra = {}) => ({ id, eventId: "a", eventName: "Consulta", guestName: "Ana", guestEmail: "ana@exemplo.com.br", phone: "", status: "confirmed", startsAt: `${day}T15:00:00Z`, endsAt: `${day}T15:30:00Z`, createdAt: `${day}T00:00:00Z`, ...extra });
// Newest meeting first, as the API sends them.
const items = [
	item("5", "2026-12-20"),
	item("4", "2026-12-15", { eventId: "b", eventName: "Mentoria", guestName: "Bia" }),
	item("3", "2026-12-12", { status: "pending" }),
	item("2", "2026-12-05", { status: "canceled" }),
	item("1", "2026-12-01", { status: "no_show" }),
];
const day = (iso) => iso.slice(0, 10);
const ids = (list) => list.map((row) => row.id);
const none = { search: "", eventId: "", from: "", to: "" };

test("each booking sits in one tab and All holds every one", () => {
	assert.deepEqual(items.map((row) => viewOf(row, NOW)), ["upcoming", "upcoming", "pending", "canceled", "past"]);
	assert.deepEqual(ids(bookingsInView(items, "upcoming", NOW)), ["4", "5"], "soonest first");
	assert.deepEqual(ids(bookingsInView(items, "past", NOW)), ["1"]);
	assert.deepEqual(ids(bookingsInView(items, "all", NOW)), ["5", "4", "3", "2", "1"]);
	assert.deepEqual(ids(items), ["5", "4", "3", "2", "1"], "the source order is left alone");
});

test("search, type and period narrow together, with both ends included", () => {
	assert.deepEqual(ids(filterBookings(items, none, day)), ["5", "4", "3", "2", "1"]);
	assert.deepEqual(ids(filterBookings(items, { ...none, search: " BIA " }, day)), ["4"]);
	assert.deepEqual(ids(filterBookings(items, { ...none, eventId: "b" }, day)), ["4"]);
	assert.deepEqual(ids(filterBookings(items, { ...none, from: "2026-12-05", to: "2026-12-12" }, day)), ["3", "2"]);
	assert.deepEqual(ids(filterBookings(items, { ...none, eventId: "b", to: "2026-12-12" }, day)), []);
});

test("a renamed type shows its latest name once", () => {
	assert.deepEqual(bookedTypes([item("2", "2026-12-02", { eventName: "Novo nome" }), item("1", "2026-12-01"), item("3", "2026-11-01", { eventId: "b", eventName: "Aula" })]), [{ id: "b", name: "Aula" }, { id: "a", name: "Novo nome" }]);
});
