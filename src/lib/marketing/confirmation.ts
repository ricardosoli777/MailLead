/**
 * The double opt-in message of each meeting type, form or list. Only approved text is ever sent; otherwise
 * the general message, otherwise the standard one.
 */
import { isConfirmationKind, readConfirmationInput } from "./confirmation-utils";
import type { ConfirmationEntry, ConfirmationItem, ConfirmationKind, ConfirmationRef, ConfirmationText } from "./confirmation-types";
import { dropSetting, readSetting, writeSetting } from "./engine";

const keyOf = (kind: ConfirmationKind, id: string) => `confirmation:${kind}:${id}`;
export const isConfirmationId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);

const empty = (): ConfirmationEntry => ({ name: "", about: "", draft: null, approved: null });

export const readEntry = async (db: D1Database, kind: ConfirmationKind, id: string): Promise<ConfirmationEntry> =>
	(await readSetting<ConfirmationEntry>(db, keyOf(kind, id))) ?? empty();

export const writeEntry = (db: D1Database, kind: ConfirmationKind, id: string, entry: ConfirmationEntry) => writeSetting(db, keyOf(kind, id), entry);

export const removeEntry = (db: D1Database, kind: ConfirmationKind, id: string) => dropSetting(db, keyOf(kind, id));

/** The first approved message among the refs, else the general one, else the standard one. */
export async function resolveConfirmationText(db: D1Database, refs: ConfirmationRef[]): Promise<ConfirmationText> {
	for (const [kind, id] of refs) {
		const { approved } = await readEntry(db, kind, id);
		if (approved) return readConfirmationInput(approved);
	}
	return readConfirmationInput(await readSetting(db, "confirmation"));
}

/** Every list and form, and the meeting types that have an entry. */
export async function listConfirmationItems(db: D1Database): Promise<ConfirmationItem[]> {
	const rows = await db.prepare("SELECT key, value FROM marketing_settings WHERE key LIKE 'confirmation:%'").all<{ key: string; value: string }>();
	const entries = new Map(rows.results.map((row) => [row.key, JSON.parse(row.value) as ConfirmationEntry]));
	const lists = await db.prepare("SELECT id, name FROM marketing_lists ORDER BY name LIMIT 100").all<{ id: string; name: string }>();
	const forms = await db.prepare("SELECT id, name FROM marketing_forms ORDER BY created_at DESC LIMIT 100").all<{ id: string; name: string }>();
	const item = (kind: ConfirmationKind, id: string, name: string): ConfirmationItem => ({ ...(entries.get(keyOf(kind, id)) ?? empty()), kind, id, name });
	const bookings = [...entries].flatMap(([key, entry]) => {
		const [, kind, id] = key.split(":");
		return isConfirmationKind(kind) && kind === "booking" ? [{ ...entry, kind, id }] : [];
	});
	return [...bookings, ...forms.results.map((row) => item("form", row.id, row.name)), ...lists.results.map((row) => item("list", row.id, row.name))];
}
