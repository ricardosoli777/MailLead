/**
 * Blocks, e-mail codes and the waitlist, kept in booking_rules so none needs a migration. Codes and waitlist
 * entries are keyed by a hash of the address; the code itself is stored only as a hash.
 */
import { and, eq, like, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { escapeLike, LIKE_ESCAPE } from "@/db/sql";
import { isMissingTableError } from "@/lib/database-errors";
import { sendEmail } from "@/lib/email/send";
import { findHostMailbox } from "./confirmation";
import { CODE_MINUTES, CODE_TRIES, mayResend, MAX_WAITLIST, newCode, readBlocks, type StoredCode } from "./guards-utils";
import { readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

async function sha(value: string) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const blocksKey = (userId: string) => `blocks:${userId}`;
const codeKey = async (eventId: string, email: string) => `code:${await sha(`${eventId}|${email}`)}`;
const waitPrefix = (eventId: string) => `wait:${eventId}:`;
const startsWith = (prefix: string) => sql`${bookingRules.key} like ${`${escapeLike(prefix)}%`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}`;

export const getBlocks = async (db: Db, userId: string) => readBlocks((await readValues(db, [blocksKey(userId)])).get(blocksKey(userId)));
export const saveBlocks = (db: Db, userId: string, blocks: string[]) => writeValue(db, blocksKey(userId), userId, readBlocks(blocks));

/** Sends a six-digit code from the host's mailbox. False when one went out too recently. */
export async function requestCode(env: CloudflareEnv, event: { id: string; userId: string; name: string }, email: string, locale: string): Promise<boolean> {
	const db = getDb(env);
	const key = await codeKey(event.id, email);
	const stored = ((await readValues(db, [key])).get(key) ?? null) as StoredCode | null;
	const now = Date.now();
	if (!mayResend(stored, now)) return false;
	const mailbox = await findHostMailbox(env, event.userId);
	if (!mailbox) throw new Error("The owner has no personal mailbox");
	const code = newCode();
	const day = new Date(now).toISOString().slice(0, 10);
	await writeValue(db, key, event.userId, { hash: await sha(`${key}|${code}`), expires: now + CODE_MINUTES * 60_000, tries: 0, sentAt: now, day, sent: stored?.day === day ? stored.sent + 1 : 1 } satisfies StoredCode);
	const portuguese = locale.toLowerCase().startsWith("pt");
	// Only the code and the type's name: nothing a visitor typed goes to an address nobody has proved yet.
	await sendEmail(env, {
		userId: event.userId,
		mailboxId: mailbox.id,
		from: mailbox.address,
		to: email,
		subject: portuguese ? `Seu código: ${code}` : `Your code: ${code}`,
		text: portuguese
			? `Seu código para agendar ${event.name} é ${code}.\n\nVale por ${CODE_MINUTES} minutos. Se não foi você, ignore este e-mail.`
			: `Your code to book ${event.name} is ${code}.\n\nIt is valid for ${CODE_MINUTES} minutes. If this was not you, ignore this e-mail.`,
	});
	return true;
}

/** Checks without using it up, so a time taken meanwhile does not cost a new code. Wrong tries are counted. */
export async function checkCode(db: Db, eventId: string, email: string, code: unknown): Promise<boolean> {
	if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return false;
	const key = await codeKey(eventId, email);
	const [row] = await db.select({ value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.key, key)).limit(1);
	if (!row) return false;
	const stored = JSON.parse(row.value) as StoredCode;
	if (stored.expires < Date.now() || stored.tries >= CODE_TRIES) return false;
	if (stored.hash === await sha(`${key}|${code.trim()}`)) return true;
	await db.update(bookingRules).set({ value: JSON.stringify({ ...stored, tries: stored.tries + 1 }) }).where(and(eq(bookingRules.key, key), eq(bookingRules.value, row.value)));
	return false;
}

export async function consumeCode(db: Db, eventId: string, email: string) {
	await db.delete(bookingRules).where(eq(bookingRules.key, await codeKey(eventId, email)));
}

/** Codes older than a day are gone; nothing else reads them. */
export async function pruneCodes(db: Db, now = new Date()) {
	try {
		await db.delete(bookingRules).where(and(like(bookingRules.key, "code:%"), lt(bookingRules.updatedAt, new Date(now.getTime() - 86_400_000))));
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
}

/** "full" when the list already holds as many people as it may. */
export async function joinWaitlist(db: Db, event: { id: string; userId: string }, name: string, email: string): Promise<"joined" | "full"> {
	const prefix = waitPrefix(event.id);
	const [count] = await db.select({ total: sql<number>`count(*)` }).from(bookingRules).where(startsWith(prefix));
	const key = `${prefix}${await sha(email)}`;
	const exists = (await readValues(db, [key])).has(key);
	if (!exists && Number(count?.total ?? 0) >= MAX_WAITLIST) return "full";
	await writeValue(db, key, event.userId, { name: name.replace(/\s+/g, " ").trim().slice(0, 120), email, createdAt: Date.now() });
	return "joined";
}

export type WaitlistEntry = { key: string; eventId: string; name: string; email: string; createdAt: string };

export async function listWaitlist(db: Db, userId: string): Promise<WaitlistEntry[]> {
	try {
		const rows = await db.select().from(bookingRules).where(and(eq(bookingRules.userId, userId), like(bookingRules.key, "wait:%"))).limit(1000);
		return rows.map((row) => {
			const value = JSON.parse(row.value) as { name: string; email: string; createdAt: number };
			return { key: row.key, eventId: row.key.split(":")[1], name: value.name, email: value.email, createdAt: new Date(value.createdAt).toISOString() };
		});
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

export async function removeWaitlist(db: Db, userId: string, key: string): Promise<boolean> {
	if (!key.startsWith("wait:")) return false;
	const rows = await db.delete(bookingRules).where(and(eq(bookingRules.key, key), eq(bookingRules.userId, userId))).returning({ key: bookingRules.key });
	return rows.length === 1;
}

/**
 * A place opened: everyone waiting for the type hears it once, first come first served, and leaves the list.
 * Never throws: the cancellation already stands.
 */
export async function notifyWaitlist(env: CloudflareEnv, booking: { eventId: string; eventName: string; userId: string }, origin: string | undefined) {
	try {
		const base = (env.APP_URL?.trim() || origin || "").replace(/\/+$/, "");
		if (!base) return;
		const db = getDb(env);
		const rows = await db.select().from(bookingRules).where(startsWith(waitPrefix(booking.eventId))).limit(MAX_WAITLIST);
		if (!rows.length) return;
		const mailbox = await findHostMailbox(env, booking.userId);
		if (!mailbox) return;
		const link = `${base}/book/${booking.userId}/${booking.eventId}`;
		for (const row of rows) {
			// Taken off the list before mailing, so a second cancellation does not mail the same person again.
			const removed = await db.delete(bookingRules).where(and(eq(bookingRules.key, row.key), eq(bookingRules.value, row.value))).returning({ key: bookingRules.key });
			if (!removed.length) continue;
			const { email } = JSON.parse(row.value) as { email: string };
			await sendEmail(env, {
				userId: booking.userId,
				mailboxId: mailbox.id,
				from: mailbox.address,
				to: email,
				subject: `Abriu um horário: ${booking.eventName}`,
				text: `Olá!\n\nAbriu um horário em ${booking.eventName}. Quem agendar primeiro fica com ele:\n${link}\n\nVocê saiu da lista de espera com este aviso.\n\n---\nA time opened up in ${booking.eventName}. First to book gets it:\n${link}`,
			}).catch((error) => console.error("Waitlist notice failed", { eventId: booking.eventId, error }));
		}
	} catch (error) {
		console.error("Waitlist notification failed", { eventId: booking.eventId, error });
	}
}
