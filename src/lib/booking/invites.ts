/**
 * Single-use links for types closed to the public. Only the hash of a link is stored, so a backup or a
 * database read gives nobody a working one.
 */
import { and, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

async function inviteKey(token: string) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
	return `once:${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

const stored = (eventId: string, used: boolean) => JSON.stringify({ eventId, used });

export async function createInvite(db: Db, eventId: string, userId: string): Promise<string> {
	const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll("+", "-").replaceAll("/", "_");
	await writeValue(db, await inviteKey(token), userId, { eventId, used: false });
	return token;
}

export async function inviteUsable(db: Db, eventId: string, token: string | null | undefined): Promise<boolean> {
	if (!token || !TOKEN.test(token)) return false;
	try {
		const [row] = await db.select({ value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.key, await inviteKey(token))).limit(1);
		return row?.value === stored(eventId, false);
	} catch (error) {
		if (isMissingTableError(error)) return false;
		throw error;
	}
}

/** Moves the link from one state to the other; false when it was not in the first, so two people cannot both use it. */
async function turn(db: Db, eventId: string, token: string, from: boolean) {
	if (!TOKEN.test(token)) return false;
	const rows = await db.update(bookingRules).set({ value: stored(eventId, !from), updatedAt: new Date() })
		.where(and(eq(bookingRules.key, await inviteKey(token)), eq(bookingRules.value, stored(eventId, from))))
		.returning({ key: bookingRules.key });
	return rows.length === 1;
}

export const claimInvite = (db: Db, eventId: string, token: string) => turn(db, eventId, token, false);

/** Gives the link back when the booking it was claimed for did not happen. */
export const releaseInvite = (db: Db, eventId: string, token: string) => turn(db, eventId, token, true);
