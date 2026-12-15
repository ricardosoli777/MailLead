/**
 * External calendars by their ICS link (R10): their busy times block booking. One row per connection in
 * booking_rules. The link is a secret, so it is sealed at rest and never sent back to the browser.
 */
import { and, eq, gt, inArray, like } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules, bookings, users } from "@/db/schema";
import { open, seal } from "@/lib/aws/secret-box";
import { isMissingTableError } from "@/lib/database-errors";
import { sendSystemEmail } from "@/lib/email/system-mail";
import { newId } from "@/lib/ids";
import { sendPushContent } from "@/lib/push/server";
import { assertResolvesPublic, isPublicHttpsUrl } from "@/lib/security/public-url";
import { normalizeTimeZone } from "@/lib/time/utils";
import { busyFromIcs, ExternalCalendarError, subtractIntervals, type BusyInterval } from "./external-utils";
import { readGoogleBusy, revokeGoogle } from "./google";
import { googleCalendarSettings } from "./google-calendar-settings";
import { listGoogleCalendarsWithToken } from "./google-calendar-list";
import { googleReadingNeedsReview, missingGoogleBookingCalendar } from "./google-calendar-settings-utils";
import { readCaldavBusy, readCaldavCredentials } from "./caldav";
import { readMicrosoftBusy } from "./microsoft";
import { disconnectProvider } from "./provider-oauth";
import { integrationKey as keyFor } from "./secret-key";
import type { ExternalCalendar, ExternalCalendarView, ExternalNet } from "./external-types";

export const MAX_EXTERNAL_CALENDARS = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REFRESH_MS = 15 * 60_000;
const PER_RUN = 4;
/** Failed reads in a row, about 45 minutes, before the owner is told and "pause" takes effect. */
export const FAILS_BEFORE_ALERT = 3;
// The longest booking window a type may offer, and a little more.
const AHEAD_MS = 185 * 86_400_000;

const prefix = (userId: string) => `ics:${userId}:`;

/** webcal:// is how calendar apps write an https link. */
export function readCalendarUrl(text: unknown): string | null {
	if (typeof text !== "string" || text.length > 2000) return null;
	const url = text.trim().replace(/^webcals?:\/\//i, "https://");
	return isPublicHttpsUrl(url) && !new URL(url).port ? url : null;
}

async function readLimited(response: Response): Promise<Uint8Array> {
	const reader = response.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BYTES) {
			await reader.cancel().catch(() => undefined);
			throw new ExternalCalendarError("too_big");
		}
		chunks.push(value);
	}
	const body = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
	return body;
}

/** Fetches the file, checking that every hop is a public https address. */
export async function fetchIcs(url: string, net: ExternalNet = {}): Promise<Uint8Array> {
	const request = net.fetch ?? fetch;
	const resolve = net.resolve ?? assertResolvesPublic;
	let next = url;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		if (!readCalendarUrl(next)) throw new ExternalCalendarError("bad_url");
		let response: Response;
		let body: Uint8Array;
		try {
			await resolve(new URL(next).hostname);
			response = await request(next, { redirect: "manual", headers: { Accept: "text/calendar" }, signal: AbortSignal.timeout(10_000) });
			if (response.status >= 300 && response.status < 400) {
				next = new URL(response.headers.get("Location") ?? "", next).href;
				continue;
			}
			if (!response.ok) throw new ExternalCalendarError("unreachable");
			body = await readLimited(response);
		} catch (error) {
			// Never the underlying message: it can carry the secret link.
			throw error instanceof ExternalCalendarError ? error : new ExternalCalendarError("unreachable");
		}
		if (!new TextDecoder().decode(body.subarray(0, 200)).replace(/^﻿/, "").trimStart().toUpperCase().startsWith("BEGIN:VCALENDAR")) throw new ExternalCalendarError("not_calendar");
		return body;
	}
	throw new ExternalCalendarError("unreachable");
}

async function readBusy(url: string, zone: string, now: number, net: ExternalNet) {
	return busyFromIcs(await fetchIcs(url, net), zone, now - 2 * 86_400_000, now + AHEAD_MS);
}

type Row = { key: string; userId: string; value: string };

function parse(row: Row): ExternalCalendar | null {
	try {
		const value = JSON.parse(row.value) as ExternalCalendar;
		return typeof value.url === "string" && Array.isArray(value.busy) ? value : null;
	} catch {
		return null;
	}
}

async function rows(env: CloudflareEnv, userIds?: string[]): Promise<Row[]> {
	try {
		return await getDb(env).select({ key: bookingRules.key, userId: bookingRules.userId, value: bookingRules.value }).from(bookingRules)
			.where(and(like(bookingRules.key, "ics:%"), userIds ? inArray(bookingRules.userId, userIds) : undefined));
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

const view = ({ id, kind, name, host, zone, onError, checkedAt, okAt, error, fails, events, unusual, busy, reviewRequired }: ExternalCalendar): ExternalCalendarView => ({ id, kind, name, host, zone, onError, checkedAt, okAt, error, fails, events, unusual, times: busy.length, ...(reviewRequired ? { reviewRequired } : {}) });

export async function listExternalCalendars(env: CloudflareEnv, userId: string): Promise<ExternalCalendarView[]> {
	return (await rows(env, [userId])).flatMap((row) => { const item = parse(row); return item ? [view(item)] : []; }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Owner-only overlay support; secrets stay on the server. */
export async function getExternalDisplayBusy(env: CloudflareEnv, userId: string, id: string): Promise<BusyInterval[]> {
	return (await rows(env, [userId])).map(parse).find(item => item?.id === id)?.busy ?? [];
}

/** Reads the link first, so only one that works is kept. */
export async function addExternalCalendar(env: CloudflareEnv, userId: string, input: { url: unknown; name: unknown; zone: unknown; onError: unknown; kind?: unknown; username?: unknown; password?: unknown }, net: ExternalNet = {}, now = Date.now()): Promise<ExternalCalendarView> {
	const credentials = input.kind === "caldav" ? readCaldavCredentials(input) : null;
	const url = credentials?.url ?? readCalendarUrl(input.url);
	if (!url) throw new ExternalCalendarError("bad_url");
	if ((await rows(env, [userId])).filter((row) => !row.key.endsWith(":google")).length >= MAX_EXTERNAL_CALENDARS) throw new ExternalCalendarError("limit");
	const zone = normalizeTimeZone(typeof input.zone === "string" ? input.zone : "UTC");
	const read = credentials ? await readCaldavBusy(credentials, zone, now - 2 * 86_400_000, now + AHEAD_MS, net) : await readBusy(url, zone, now, net);
	const id = newId("ics");
	const host = new URL(url).hostname;
	const item: ExternalCalendar = {
		id, host, zone,
		...(credentials ? { kind: "caldav" as const } : {}),
		name: (typeof input.name === "string" ? input.name.trim().slice(0, 80) : "") || host,
		url: await seal(credentials ? JSON.stringify(credentials) : url, await keyFor(env)),
		onError: input.onError === "pause" ? "pause" : "keep",
		checkedAt: now, okAt: now, error: "", fails: 0,
		events: read.events, unusual: read.unusual, busy: read.busy,
	};
	await getDb(env).insert(bookingRules).values({ key: `${prefix(userId)}${id}`, userId, value: JSON.stringify(item), updatedAt: new Date(now) });
	return view(item);
}

/** Written with an update only, so a read finishing after the owner removed the link does not bring it back. */
const store = (env: CloudflareEnv, key: string, item: ExternalCalendar, now: number, expectedValue?: string) =>
	getDb(env).update(bookingRules).set({ value: JSON.stringify(item), updatedAt: new Date(now) })
		.where(and(eq(bookingRules.key, key), expectedValue === undefined ? undefined : eq(bookingRules.value, expectedValue)))
		.returning({ key: bookingRules.key });

/** Save renewed authorization first. Unavailable old choices must not trap the owner with an expired token. */
export async function saveGoogleCalendar(env: CloudflareEnv, userId: string, refreshToken: string, zone: string, net: ExternalNet = {}, now = Date.now()): Promise<boolean> {
	const previous = await googleRow(env, userId);
	const item: ExternalCalendar = {
		id: "google", kind: "google", name: "Google Agenda", host: "google.com", zone: normalizeTimeZone(zone),
		url: await seal(refreshToken, await keyFor(env)),
		onError: previous?.item.onError ?? "keep", checkedAt: now, okAt: 0, error: "review", fails: 0,
		events: previous?.item.events ?? 0, unusual: 0, busy: previous?.item.busy ?? [],
		reviewRequired: true, revision: crypto.randomUUID(),
	};
	const values = { value: JSON.stringify(item), updatedAt: new Date(now) };
	await getDb(env).insert(bookingRules).values({ key: `${prefix(userId)}google`, userId, ...values }).onConflictDoUpdate({ target: bookingRules.key, set: values });
	await refreshGoogleCalendar(env, userId, net, now);
	const saved = await googleRow(env, userId);
	return !!saved && !saved.item.error && !googleReadingNeedsReview(saved.item, await googleCalendarSettings(env, userId));
}

async function googleRow(env: CloudflareEnv, userId: string) {
	const row = (await rows(env, [userId])).find((candidate) => candidate.key === `${prefix(userId)}google`);
	const item = row && parse(row);
	return row && item ? { row, item } : null;
}

/** A new revision prevents an in-flight read from reopening bookings for previous choices. */
export async function requireGoogleCalendarReview(env: CloudflareEnv, userId: string): Promise<void> {
	for (let attempt = 0; attempt < 3; attempt++) {
		const found = await googleRow(env, userId);
		if (!found) throw new ExternalCalendarError("reconnect");
		const next = { ...found.item, reviewRequired: true, revision: crypto.randomUUID() };
		if ((await store(env, found.row.key, next, Date.now(), found.row.value)).length) return;
	}
	throw new ExternalCalendarError("unreachable");
}

export async function saveMicrosoftCalendar(env: CloudflareEnv, userId: string, zone: string, net: ExternalNet = {}, now = Date.now()): Promise<void> {
	const busy = await readMicrosoftBusy(env, userId, now - 2 * 86_400_000, now + AHEAD_MS, net);
	const item: ExternalCalendar = { id: "microsoft", kind: "microsoft", name: "Outlook", host: "microsoft.com", zone: normalizeTimeZone(zone), url: await seal("microsoft", await keyFor(env)), onError: "keep", checkedAt: now, okAt: now, error: "", fails: 0, events: busy.length, unusual: 0, busy };
	const values = { value: JSON.stringify(item), updatedAt: new Date(now) };
	await getDb(env).insert(bookingRules).values({ key: `${prefix(userId)}microsoft`, userId, ...values }).onConflictDoUpdate({ target: bookingRules.key, set: values });
}

/** Null when the person has no Google account connected, or its token can no longer be opened. */
export async function googleRefreshToken(env: CloudflareEnv, userId: string): Promise<string | null> {
	const found = await googleRow(env, userId);
	return found ? open(found.item.url, await keyFor(env)) : null;
}

export async function googleCalendarReviewRequired(env: CloudflareEnv, userId: string): Promise<boolean> {
	const found = await googleRow(env, userId);
	return !!found && googleReadingNeedsReview(found.item, await googleCalendarSettings(env, userId));
}

export async function refreshGoogleCalendar(env: CloudflareEnv, userId: string, net: ExternalNet = {}, now = Date.now()): Promise<void> {
	const found = await googleRow(env, userId);
	if (found) await refreshRow(env, found.row, found.item, net, now);
}

async function alertOwner(env: CloudflareEnv, userId: string, item: ExternalCalendar) {
	const title = "Agenda externa sem leitura";
	const effect = item.reviewRequired || item.onError === "pause" ? "Os horários ficam fechados até revisar as agendas e concluir uma leitura válida." : "Continuam valendo os horários ocupados da última leitura.";
	const text = `Não foi possível ler a agenda "${item.name}". ${effect}`;
	try {
		await sendPushContent(env, [userId], { title, body: text, tag: `ics:${item.id}`, url: "/calendar/connections" });
		const [user] = await getDb(env).select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
		const origin = env.APP_URL?.trim().replace(/\/$/, "") ?? "";
		if (user) await sendSystemEmail(env, { to: user.email, subject: title, text: `${text}\n\n${origin}/calendar/connections`, });
	} catch (error) {
		console.error("External calendar alert failed", { userId, error });
	}
}

async function refreshRow(env: CloudflareEnv, row: Row, item: ExternalCalendar, net: ExternalNet, now: number): Promise<ExternalCalendar> {
	let next: ExternalCalendar;
	try {
		const url = await open(item.url, await keyFor(env));
		if (!url) throw new ExternalCalendarError("unreadable_key");
		const settings = item.kind === "google" ? await googleCalendarSettings(env, row.userId) : null;
		if (settings && missingGoogleBookingCalendar(settings, await listGoogleCalendarsWithToken(env, url, net))) throw new ExternalCalendarError("calendar_unavailable");
		const read = item.kind === "google"
			? await readGoogleBusy(env, url, now - 2 * 86_400_000, now + AHEAD_MS, net, settings!.blocking).then((busy) => ({ busy, events: busy.length, unusual: 0 }))
			: item.kind === "microsoft" ? await readMicrosoftBusy(env, row.userId, now - 2 * 86_400_000, now + AHEAD_MS, net).then((busy) => ({ busy, events: busy.length, unusual: 0 }))
			: item.kind === "caldav" ? await readCaldavBusy(JSON.parse(url), item.zone, now - 2 * 86_400_000, now + AHEAD_MS, net)
			: await readBusy(url, item.zone, now, net);
		next = { ...item, checkedAt: now, okAt: now, error: "", fails: 0, events: read.events, unusual: read.unusual, busy: read.busy };
		if (item.kind === "google") {
			next.reviewRequired = false;
			next.settingsRevision = settings?.revision;
		}
	} catch (error) {
		const code = error instanceof ExternalCalendarError ? error.code : "unreachable";
		next = { ...item, checkedAt: now, error: code, fails: item.fails + 1 };
		if (item.kind === "google" && code === "calendar_unavailable") next.reviewRequired = true;
	}
	if (!(await store(env, row.key, next, now, row.value)).length) return item;
	if (next.fails === FAILS_BEFORE_ALERT) await alertOwner(env, row.userId, next);
	return next;
}

/** Reads one again now, or changes what happens when it cannot be read. Null when it is not the owner's. */
export async function updateExternalCalendar(env: CloudflareEnv, userId: string, id: string, change: { onError?: unknown; refresh?: unknown }, net: ExternalNet = {}, now = Date.now()): Promise<ExternalCalendarView | null> {
	const row = (await rows(env, [userId])).find((candidate) => candidate.key === `${prefix(userId)}${id}`);
	let item = row && parse(row);
	if (!row || !item) return null;
	if (change.onError === "pause" || change.onError === "keep") {
		item = { ...item, onError: change.onError };
		if (!(await store(env, row.key, item, now, row.value)).length) throw new ExternalCalendarError("unreachable");
		row.value = JSON.stringify(item);
	}
	if (change.refresh) item = await refreshRow(env, row, item, net, now);
	return view(item);
}

export async function removeExternalCalendar(env: CloudflareEnv, userId: string, id: string, net: ExternalNet = {}): Promise<boolean> {
	if (id === "microsoft") await disconnectProvider(env, "microsoft", userId);
	// Google is also told to forget the permission.
	const token = id === "google" ? await googleRefreshToken(env, userId) : null;
	if (token) await revokeGoogle(token, net);
	const removed = await getDb(env).delete(bookingRules).where(and(eq(bookingRules.key, `${prefix(userId)}${id}`), eq(bookingRules.userId, userId))).returning({ key: bookingRules.key });
	return removed.length === 1;
}

/** The five-minute cron: the links read longest ago, each at most every fifteen minutes. */
export async function runExternalCalendars(env: CloudflareEnv, net: ExternalNet = {}, now = Date.now()): Promise<number> {
	const due = (await rows(env)).flatMap((row) => { const item = parse(row); return item && now - item.checkedAt >= REFRESH_MS ? [{ row, item }] : []; })
		.sort((a, b) => a.item.checkedAt - b.item.checkedAt).slice(0, PER_RUN);
	for (const { row, item } of due) await refreshRow(env, row, item, net, now);
	return due.length;
}

/**
 * The host's own bookings still to come, which may be copied into their external calendar. The app already holds
 * those times itself, and counting the copy would close the other seats of a group time.
 */
async function ownTimes(env: CloudflareEnv, userId: string): Promise<BusyInterval[]> {
	try {
		const own = await getDb(env).select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt }).from(bookings)
			.where(and(eq(bookings.userId, userId), eq(bookings.status, "confirmed"), gt(bookings.endsAt, new Date())));
		return own.map((row) => [Math.floor(row.startsAt.getTime() / 1000), Math.ceil(row.endsAt.getTime() / 1000)]);
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

/** What blocks these hosts. `closed` when a link set to pause cannot be read: then no time is offered. */
export async function getExternalBusy(env: CloudflareEnv, userIds: string[]): Promise<{ closed: boolean; busy: BusyInterval[] }> {
	let closed = false;
	const byUser = new Map<string, BusyInterval[]>();
	for (const row of await rows(env, userIds)) {
		const item = parse(row);
		if (!item) continue;
		if (item.kind === "google") {
			const settings = await googleCalendarSettings(env, row.userId);
			if (googleReadingNeedsReview(item, settings)) closed = true;
		}
		if (item.onError === "pause" && item.fails >= FAILS_BEFORE_ALERT) closed = true;
		byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), ...item.busy]);
	}
	const busy: BusyInterval[] = [];
	for (const [userId, times] of byUser) busy.push(...subtractIntervals(times, await ownTimes(env, userId)));
	return { closed, busy };
}
