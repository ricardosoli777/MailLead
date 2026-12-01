/**
 * SMS reminders, kept in booking_rules so none needs a migration. One message per booking, only to a number the
 * guest asked to be reminded on, within the owner's daily limit and countries.
 */
import { and, eq, gt, like, lt, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingMessages, bookingRules, bookings, users } from "@/db/schema";
import { open, seal } from "@/lib/aws/secret-box";
import { newId } from "@/lib/ids";
import { stillInCalendar } from "./bookings";
import { readValues, writeValue } from "./rules";
import { integrationKey } from "./secret-key";
import { registerSenderName, sendSms } from "./sms-providers";
import type { SmsConfig, SmsConsent, StoredSmsConfig } from "./sms-types";
import { countryAllowed, DEFAULT_SMS_CONFIG, isSenderName, smsReminderText, SMS_LEADS } from "./sms-utils";
import { assignedHost } from "@/lib/booking/teams";

type Db = ReturnType<typeof getDb>;

const configKey = (userId: string) => `sms-config:${userId}`;
const consentKey = (bookingId: string) => `sms:${bookingId}`;
const stopKey = (token: string) => `sms-stop:${token}`;
const MAX_PER_RUN = 30;
/** A number gets at most this many a day from one owner, however many bookings name it. */
const PER_NUMBER = 2;

const sha = async (value: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const blockKey = async (userId: string, phone: string) => `sms-block:${await sha(`${userId}|${phone}`)}`;

export async function getSmsConfig(db: Db, userId: string): Promise<StoredSmsConfig> {
	const value = (await readValues(db, [configKey(userId)])).get(configKey(userId)) as Partial<StoredSmsConfig> | undefined;
	return { ...DEFAULT_SMS_CONFIG, secret: "", origin: "", ...value };
}

export const smsActive = (config: StoredSmsConfig) => config.provider !== "off" && !!config.secret && !!config.origin;

/** An empty secret keeps the stored one, unless the provider changed. */
export async function saveSmsConfig(env: CloudflareEnv, userId: string, input: SmsConfig, secret: string, origin: string): Promise<StoredSmsConfig | "secret"> {
	const db = getDb(env);
	const current = await getSmsConfig(db, userId);
	const sealed = secret ? await seal(secret, await integrationKey(env)) : input.provider === current.provider ? current.secret : "";
	if (input.provider !== "off" && !sealed) return "secret";
	const stored: StoredSmsConfig = { ...input, secret: sealed, origin: origin.replace(/\/+$/, "") };
	await writeValue(db, configKey(userId), userId, stored);
	return stored;
}

const counterValue = async (db: Db, key: string) => Number((await readValues(db, [key])).get(key) ?? 0);

/**
 * Moves a counter by one only if nobody moved it since it was read, so simultaneous sends cannot share the
 * same allowance. False when the limit is reached.
 */
async function count(db: Db, key: string, userId: string, step: 1 | -1, limit = Infinity): Promise<boolean> {
	await db.insert(bookingRules).values({ key, userId, value: "0", updatedAt: new Date() }).onConflictDoNothing();
	for (;;) {
		const current = await counterValue(db, key);
		if (step > 0 ? current >= limit : current <= 0) return false;
		const moved = await db.update(bookingRules).set({ value: String(current + step), updatedAt: new Date() }).where(and(eq(bookingRules.key, key), eq(bookingRules.value, String(current)))).returning({ key: bookingRules.key });
		if (moved.length) return true;
	}
}

/** Counts before sending, so a failure that was billed still uses up the day's allowance. */
async function spend(db: Db, config: StoredSmsConfig, userId: string, phone: string, now: Date): Promise<string | null> {
	const day = now.toISOString().slice(0, 10);
	const total = `sms-count:${userId}:${day}`;
	const number = `sms-count:${await sha(`${userId}|${phone}`)}:${day}`;
	if (!(await count(db, total, userId, 1, config.dailyLimit))) return "Daily SMS limit reached";
	if (await count(db, number, userId, 1, PER_NUMBER)) return null;
	await count(db, total, userId, -1);
	return "This number already had its messages today";
}

/** Registers the saved sender name with Zernio, using the saved key. */
export async function registerSender(env: CloudflareEnv, userId: string) {
	const config = await getSmsConfig(getDb(env), userId);
	if (config.provider !== "zernio" || !config.secret || !isSenderName(config.from)) throw new Error("Save Zernio, its key and a sender name first");
	const secret = await open(config.secret, await integrationKey(env));
	if (!secret) throw new Error("The SMS key can no longer be read. Enter it again.");
	await registerSenderName(secret, config.from);
}

/** `phone` is digits with the dial code. Throws with the provider's reason. */
export async function deliverSms(env: CloudflareEnv, userId: string, phone: string, text: string, once: string, now = new Date()) {
	const db = getDb(env);
	const config = await getSmsConfig(db, userId);
	if (!smsActive(config)) throw new Error("SMS is off");
	if (!countryAllowed(phone, config.countries)) throw new Error("Country not allowed");
	const secret = await open(config.secret, await integrationKey(env));
	if (!secret) throw new Error("The SMS key can no longer be read. Enter it again.");
	const refused = await spend(db, config, userId, phone, now);
	if (refused) throw new Error(refused);
	await sendSms(config, secret, `+${phone}`, text, once);
}

/** Records that the guest asked for the reminder. A number that said stop stays stopped. */
export async function recordSmsConsent(db: Db, userId: string, bookingId: string, phone: string, now = new Date()) {
	if ((await readValues(db, [await blockKey(userId, phone)])).size) return;
	const token = newId().slice(0, 16);
	await writeValue(db, consentKey(bookingId), userId, { phone, token, at: now.toISOString() } satisfies SmsConsent);
	await writeValue(db, stopKey(token), userId, { bookingId });
}

async function findStop(db: Db, token: string) {
	if (!/^[A-Za-z0-9_-]{16}$/.test(token)) return null;
	const [row] = await db.select({ userId: bookingRules.userId, value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.key, stopKey(token))).limit(1);
	return row ? { userId: row.userId, bookingId: (JSON.parse(row.value) as { bookingId: string }).bookingId } : null;
}

export const stopLinkExists = async (db: Db, token: string) => !!(await findStop(db, token));

/** Blocks the number for this owner. False for an unknown link; using it twice is harmless. */
export async function stopSms(db: Db, token: string): Promise<boolean> {
	const stop = await findStop(db, token);
	if (!stop) return false;
	const consent = (await readValues(db, [consentKey(stop.bookingId)])).get(consentKey(stop.bookingId)) as SmsConsent | undefined;
	if (consent) {
		await writeValue(db, await blockKey(stop.userId, consent.phone), stop.userId, { at: new Date().toISOString() });
		await db.delete(bookingRules).where(eq(bookingRules.key, consentKey(stop.bookingId)));
	}
	return true;
}

export async function runSmsReminders(env: CloudflareEnv, now = new Date()): Promise<number> {
	const db = getDb(env);
	await db.delete(bookingRules).where(and(like(bookingRules.key, "sms-count:%"), lt(bookingRules.updatedAt, new Date(now.getTime() - 7 * 86_400_000))));
	const horizon = new Date(now.getTime() + Math.max(...SMS_LEADS) * 60_000);
	const upcoming = await db.select().from(bookings).where(and(eq(bookings.status, "confirmed"), gt(bookings.startsAt, now), lte(bookings.startsAt, horizon))).orderBy(bookings.startsAt).limit(500);
	const consents = new Map<string, unknown>();
	// D1 takes at most 100 parameters in a query.
	for (let from = 0; from < upcoming.length; from += 90) {
		for (const [key, value] of await readValues(db, upcoming.slice(from, from + 90).map((booking) => consentKey(booking.id)))) consents.set(key, value);
	}
	const configs = new Map<string, StoredSmsConfig>();
	let sent = 0;
	for (const booking of upcoming) {
		if (sent >= MAX_PER_RUN) break;
		const consent = consents.get(consentKey(booking.id)) as SmsConsent | undefined;
		if (!consent) continue;
		const config = configs.get(booking.userId) ?? await getSmsConfig(db, booking.userId);
		configs.set(booking.userId, config);
		const due = booking.startsAt.getTime() - config.leadMinutes * 60_000;
		// Asked for after the reminder time: the guest just booked, so nothing goes out at once.
		if (!smsActive(config) || now.getTime() < due || Date.parse(consent.at) > due) continue;
		if ((await readValues(db, [await blockKey(booking.userId, consent.phone)])).size || !(await stillInCalendar(db, booking))) continue;
		const key = `${booking.id}|sms|${Math.floor(booking.startsAt.getTime() / 1000)}`;
		if (!(await db.insert(bookingMessages).values({ key, bookingId: booking.id }).onConflictDoNothing().returning({ key: bookingMessages.key })).length) continue;
		sent++;
		try {
			const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, booking.userId)).limit(1);
			const text = smsReminderText({ locale: booking.locale, eventName: booking.eventName, hostName: (await assignedHost(db, booking.id))?.name ?? host?.name ?? "", startsAt: booking.startsAt, timeZone: booking.timeZone, stopUrl: `${config.origin}/sms/${consent.token}` });
			await deliverSms(env, booking.userId, consent.phone, text, key, now);
			await db.update(bookingMessages).set({ status: "sent" }).where(eq(bookingMessages.key, key));
		} catch (error) {
			// Not retried: a refused number must not be billed again and again.
			const message = error instanceof Error ? error.message : String(error);
			console.error("Booking SMS failed", { bookingId: booking.id, error: message });
			await db.update(bookingMessages).set({ status: "failed", error: message.slice(0, 300) }).where(eq(bookingMessages.key, key));
		}
	}
	return sent;
}
