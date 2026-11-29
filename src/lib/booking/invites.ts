/**
 * Single-use links for types closed to the public, optionally expiring. Only the hash of a link is stored, so a
 * backup or a database read gives nobody a working one.
 */
import { and, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
export { INVITE_DAYS } from "./invite-days";
import { INVITE_DAYS } from "./invite-days";

async function inviteKey(token: string) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
	return `once:${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

type Stored = { eventId: string; used: boolean; expires?: number };

/** `days` 0 never expires; links made before expiry existed have none either. */
export async function createInvite(db: Db, eventId: string, userId: string, days = 0): Promise<string> {
	const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll("+", "-").replaceAll("/", "_");
	const value: Stored = { eventId, used: false, ...(INVITE_DAYS.includes(days) && days ? { expires: Date.now() + days * 86_400_000 } : {}) };
	await writeValue(db, await inviteKey(token), userId, value);
	return token;
}

async function read(db: Db, token: string) {
	const key = await inviteKey(token);
	const [row] = await db.select({ value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.key, key)).limit(1);
	return row ? { key, raw: row.value, value: JSON.parse(row.value) as Stored } : null;
}

const usable = (value: Stored, eventId: string) => value.eventId === eventId && !value.used && (!value.expires || value.expires > Date.now());

export async function inviteUsable(db: Db, eventId: string, token: string | null | undefined): Promise<boolean> {
	if (!token || !TOKEN.test(token)) return false;
	try {
		const found = await read(db, token);
		return !!found && usable(found.value, eventId);
	} catch (error) {
		if (isMissingTableError(error)) return false;
		throw error;
	}
}

/** Moves the link from one state to the other only if nobody changed it meanwhile, so two people cannot both use it. */
async function turn(db: Db, eventId: string, token: string, used: boolean) {
	if (!TOKEN.test(token)) return false;
	const found = await read(db, token);
	if (!found || found.value.eventId !== eventId || found.value.used === used || (used && !usable(found.value, eventId))) return false;
	const rows = await db.update(bookingRules).set({ value: JSON.stringify({ ...found.value, used }), updatedAt: new Date() })
		.where(and(eq(bookingRules.key, found.key), eq(bookingRules.value, found.raw)))
		.returning({ key: bookingRules.key });
	return rows.length === 1;
}

export const claimInvite = (db: Db, eventId: string, token: string) => turn(db, eventId, token, true);

/** Gives the link back when the booking it was claimed for did not happen. */
export const releaseInvite = (db: Db, eventId: string, token: string) => turn(db, eventId, token, false);
