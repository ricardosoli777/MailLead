/**
 * Google Calendar by OAuth (R10, R11). The installation has one OAuth client, typed by the primary
 * administrator; each person connects their own account. The client secret and the refresh tokens are sealed.
 * Docs: https://developers.google.com/identity/protocols/oauth2/web-server
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { open, seal } from "@/lib/aws/secret-box";
import { ExternalCalendarError, mergeIntervals, type BusyInterval } from "./external-utils";
import type { ExternalNet } from "./external-types";
import { readValues, writeValue } from "./rules";
import { integrationKey } from "./secret-key";

/** Busy times, owned events, calendar discovery and app-created calendars; no shared-calendar management. */
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.events.owned", "https://www.googleapis.com/auth/calendar.calendarlist.readonly", "https://www.googleapis.com/auth/calendar.app.created"];
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const APP_KEY = "google-app";
const STATE_MINUTES = 10;
// One free/busy question covers a limited span, so a long window is asked in pieces.
const CHUNK_MS = 60 * 86_400_000;

type App = { clientId: string; clientSecret: string };

export const redirectUri = (env: CloudflareEnv, requestOrigin: string) => `${(env.APP_URL?.trim() || requestOrigin).replace(/\/+$/, "")}/api/booking/google/callback`;

export async function getGoogleClientId(env: CloudflareEnv): Promise<string | null> {
	return ((await readValues(getDb(env), [APP_KEY])).get(APP_KEY) as App | undefined)?.clientId ?? null;
}

async function getApp(env: CloudflareEnv): Promise<App> {
	const stored = (await readValues(getDb(env), [APP_KEY])).get(APP_KEY) as App | undefined;
	const clientSecret = stored ? await open(stored.clientSecret, await integrationKey(env)) : null;
	if (!stored || !clientSecret) throw new ExternalCalendarError("google_app");
	return { clientId: stored.clientId, clientSecret };
}

/** False when the two values do not look like a Google OAuth client. */
export async function saveGoogleApp(env: CloudflareEnv, userId: string, clientId: unknown, clientSecret: unknown): Promise<boolean> {
	const id = typeof clientId === "string" ? clientId.trim() : "";
	const secret = typeof clientSecret === "string" ? clientSecret.trim() : "";
	if (!/^[\w-]{5,200}\.apps\.googleusercontent\.com$/.test(id) || secret.length < 10 || secret.length > 200 || /\s/.test(secret)) return false;
	await writeValue(getDb(env), APP_KEY, userId, { clientId: id, clientSecret: await seal(secret, await integrationKey(env)) });
	return true;
}

export const removeGoogleApp = (env: CloudflareEnv) => getDb(env).delete(bookingRules).where(eq(bookingRules.key, APP_KEY));

const stateKey = (userId: string) => `gstate:${userId}`;

async function digest(text: string) {
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Where to send the person to consent. The state ties the answer to this person, once, for a few minutes. */
export async function startGoogleConnect(env: CloudflareEnv, userId: string, redirect: string, zone: string, now = Date.now()): Promise<string> {
	const { clientId } = await getApp(env);
	const state = [...crypto.getRandomValues(new Uint8Array(24))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	await writeValue(getDb(env), stateKey(userId), userId, { hash: await digest(state), until: now + STATE_MINUTES * 60_000, zone });
	return `${AUTH_URL}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: GOOGLE_SCOPES.join(" "), access_type: "offline", prompt: "consent", state })}`;
}

async function tokenRequest(body: Record<string, string>, net: ExternalNet) {
	const response = await (net.fetch ?? fetch)(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(8_000) })
		.catch(() => { throw new ExternalCalendarError("unreachable"); });
	const data = await response.json().catch(() => null) as { access_token?: string; refresh_token?: string; scope?: string; error?: string } | null;
	if (!response.ok || !data?.access_token) {
		if (data?.error === "invalid_grant") throw new ExternalCalendarError("reconnect");
		throw new ExternalCalendarError(data?.error === "invalid_client" ? "google_app" : "unreachable");
	}
	return data as { access_token: string; refresh_token?: string; scope?: string };
}

/** Checks the answer from Google and returns the refresh token and the zone chosen when it began. */
export async function finishGoogleConnect(env: CloudflareEnv, userId: string, input: { code: string; state: string; redirect: string }, net: ExternalNet = {}, now = Date.now()): Promise<{ refreshToken: string; zone: string }> {
	const db = getDb(env);
	const saved = (await readValues(db, [stateKey(userId)])).get(stateKey(userId)) as { hash: string; until: number; zone: string } | undefined;
	if (!saved || !input.state || saved.until < now || saved.hash !== await digest(input.state)) throw new ExternalCalendarError("expired");
	await db.delete(bookingRules).where(eq(bookingRules.key, stateKey(userId)));
	const app = await getApp(env);
	const token = await tokenRequest({ client_id: app.clientId, client_secret: app.clientSecret, code: input.code, grant_type: "authorization_code", redirect_uri: input.redirect }, net);
	// The consent screen lets a person untick a permission; without both the connection would half work.
	const granted = (token.scope ?? "").split(" ");
	if (!token.refresh_token || !GOOGLE_SCOPES.every((scope) => granted.includes(scope))) throw new ExternalCalendarError("permission");
	return { refreshToken: token.refresh_token, zone: saved.zone };
}

async function accessToken(env: CloudflareEnv, refreshToken: string, net: ExternalNet): Promise<string> {
	const app = await getApp(env);
	return (await tokenRequest({ client_id: app.clientId, client_secret: app.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken }, net)).access_token;
}

/** One call to the Calendar API with a fresh access token. */
export async function googleApi(env: CloudflareEnv, refreshToken: string, path: string, init: { method: string; body?: unknown }, net: ExternalNet = {}): Promise<Response> {
	const token = await accessToken(env, refreshToken, net);
	return (net.fetch ?? fetch)(`${API}${path}`, { method: init.method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(8_000) })
		.catch(() => { throw new ExternalCalendarError("unreachable"); });
}

/** Busy times of the main calendar, in epoch seconds. */
export async function readGoogleBusy(env: CloudflareEnv, refreshToken: string, from: number, to: number, net: ExternalNet = {}, ids: string[] = ["primary"]): Promise<BusyInterval[]> {
	const busy: BusyInterval[] = [];
	if (!ids.length) return busy;
	for (let start = from; start < to; start += CHUNK_MS) {
		const response = await googleApi(env, refreshToken, "/freeBusy", { method: "POST", body: { timeMin: new Date(start).toISOString(), timeMax: new Date(Math.min(start + CHUNK_MS, to)).toISOString(), items: ids.map(id => ({id})) } }, net);
		const data = await response.json().catch(() => null) as { calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: { reason?: string }[] }> } | null;
		// An answer with errors is not "free": keeping the last reading is safer than offering everything.
		for (const id of ids) {
			const calendar = data?.calendars?.[id];
			if (calendar?.errors?.some(error => error.reason === "notFound" || error.reason === "forbidden")) throw new ExternalCalendarError("calendar_unavailable");
			if (!response.ok || !calendar || calendar.errors?.length) throw new ExternalCalendarError("unreachable");
			for (const time of calendar.busy ?? []) busy.push([Math.floor(Date.parse(time.start) / 1000), Math.ceil(Date.parse(time.end) / 1000)]);
		}
	}
	return mergeIntervals(busy.filter(([start, end]) => Number.isFinite(start) && end > start));
}

export async function revokeGoogle(refreshToken: string, net: ExternalNet = {}): Promise<void> {
	await (net.fetch ?? fetch)(REVOKE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refreshToken }).toString(), signal: AbortSignal.timeout(8_000) }).catch(() => undefined);
}

/** The same booking always gets the same event id (letters a-v and digits), so nothing has to be stored. */
export const googleEventId = async (bookingId: string) => (await digest(`maillead:${bookingId}`)).slice(0, 40);
