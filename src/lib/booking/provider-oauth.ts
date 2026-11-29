/** Delegated OAuth with PKCE, single-use state, encrypted credentials and a database refresh lease. */
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { open, seal } from "@/lib/aws/secret-box";
import { readValues, writeValue } from "./rules";
import { integrationKey } from "./secret-key";
import { ExternalCalendarError } from "./external-utils";
import type { ExternalNet } from "./external-types";
import type { BookingProvider, ProviderApp, ProviderTokens } from "./provider-types";

export const PROVIDER_SCOPES = {
	microsoft: ["offline_access", "https://graph.microsoft.com/Calendars.ReadWrite"],
	zoom: ["meeting:write:meeting", "meeting:read:meeting", "meeting:update:meeting", "meeting:delete:meeting", "meeting:read:list_meetings"],
};
export const isBookingProvider = (value: string): value is BookingProvider => value === "microsoft" || value === "zoom";
const appKey = (provider: BookingProvider) => `provider-app:${provider}`;
const tokenKey = (provider: BookingProvider, userId: string) => `provider-token:${provider}:${userId}`;
const stateKey = (provider: BookingProvider, userId: string) => `provider-state:${provider}:${userId}`;
const bytes = (value: string) => new TextEncoder().encode(value);
const base64url = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (value: string) => base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(value))));
export const providerRedirect = (env: CloudflareEnv, origin: string, provider: BookingProvider) => `${(env.APP_URL?.trim() || origin).replace(/\/+$/, "")}/api/booking/providers/${provider}/callback`;

export async function providerSetup(env: CloudflareEnv, provider: BookingProvider) {
	const app = (await readValues(getDb(env), [appKey(provider)])).get(appKey(provider)) as ProviderApp | undefined;
	return app ? { clientId: app.clientId, tenant: app.tenant } : null;
}

export async function saveProviderApp(env: CloudflareEnv, userId: string, provider: BookingProvider, input: { clientId?: unknown; clientSecret?: unknown; tenant?: unknown }): Promise<boolean> {
	const clientId = typeof input.clientId === "string" ? input.clientId.trim() : "";
	const secret = typeof input.clientSecret === "string" ? input.clientSecret.trim() : "";
	const tenant = provider === "microsoft" && typeof input.tenant === "string" ? input.tenant.trim() || "common" : "common";
	if (!/^[\w-]{5,200}$/.test(clientId) || secret.length < 10 || secret.length > 500 || /\s/.test(secret) || !/^(common|organizations|consumers|[a-fA-F0-9-]{36})$/.test(tenant)) return false;
	await writeValue(getDb(env), appKey(provider), userId, { clientId, clientSecret: await seal(secret, await integrationKey(env)), tenant });
	return true;
}

export const removeProviderApp = (env: CloudflareEnv, provider: BookingProvider) => getDb(env).delete(bookingRules).where(eq(bookingRules.key, appKey(provider)));

async function appFor(env: CloudflareEnv, provider: BookingProvider): Promise<ProviderApp> {
	const app = (await readValues(getDb(env), [appKey(provider)])).get(appKey(provider)) as ProviderApp | undefined;
	const secret = app && await open(app.clientSecret, await integrationKey(env));
	if (!app || !secret) throw new ExternalCalendarError("provider_app");
	return { ...app, clientSecret: secret };
}

export async function startProviderConnect(env: CloudflareEnv, provider: BookingProvider, userId: string, redirect: string, zone: string, now = Date.now()) {
	const app = await appFor(env, provider);
	const state = random();
	const verifier = random();
	await writeValue(getDb(env), stateKey(provider, userId), userId, { hash: await hash(state), verifier: await seal(verifier, await integrationKey(env)), redirect, zone, until: now + 600_000 });
	const query = new URLSearchParams({ client_id: app.clientId, response_type: "code", redirect_uri: redirect, state, ...(provider === "microsoft" ? { code_challenge: await hash(verifier), code_challenge_method: "S256", scope: PROVIDER_SCOPES[provider].join(" ") } : {}) });
	return `${provider === "microsoft" ? `https://login.microsoftonline.com/${app.tenant}/oauth2/v2.0/authorize` : "https://zoom.us/oauth/authorize"}?${query}`;
}

async function requestToken(app: ProviderApp, provider: BookingProvider, body: Record<string, string>, net: ExternalNet, now: number): Promise<ProviderTokens> {
	const basic = btoa(`${app.clientId}:${app.clientSecret}`);
	const response = await (net.fetch ?? fetch)(provider === "microsoft" ? `https://login.microsoftonline.com/${app.tenant}/oauth2/v2.0/token` : "https://zoom.us/oauth/token", {
		method: "POST", redirect: "error", signal: AbortSignal.timeout(8_000),
		headers: { "Content-Type": "application/x-www-form-urlencoded", ...(provider === "zoom" ? { Authorization: `Basic ${basic}` } : {}) },
		body: new URLSearchParams({ ...body, ...(provider === "microsoft" ? { client_id: app.clientId, client_secret: app.clientSecret, scope: PROVIDER_SCOPES.microsoft.join(" ") } : {}) }).toString(),
	}).catch(() => { throw new ExternalCalendarError("unreachable"); });
	const data = await response.json().catch(() => null) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; scope?: string } | null;
	if (!response.ok || !data?.access_token) throw new ExternalCalendarError(data?.error === "invalid_grant" ? "reconnect" : data?.error === "invalid_client" ? "provider_app" : "unreachable");
	if (provider === "microsoft" && !data.scope?.split(" ").some((scope) => /(^|\/)Calendars.ReadWrite$/i.test(scope))) throw new ExternalCalendarError("permission");
	if (provider === "zoom" && !PROVIDER_SCOPES.zoom.every((scope) => data.scope?.split(" ").includes(scope))) throw new ExternalCalendarError("permission");
	return { accessToken: data.access_token, refreshToken: data.refresh_token ?? body.refresh_token ?? "", expiresAt: now + Math.min(86_400, Math.max(0, Number(data.expires_in) || 0)) * 1000 };
}

export async function finishProviderConnect(env: CloudflareEnv, provider: BookingProvider, userId: string, input: { state: string; code: string; redirect: string }, net: ExternalNet = {}, now = Date.now()) {
	const db = getDb(env);
	const key = stateKey(provider, userId);
	const [row] = await db.select().from(bookingRules).where(eq(bookingRules.key, key)).limit(1);
	const state = row ? JSON.parse(row.value) as { hash: string; verifier: string; redirect: string; until: number; zone: string } : null;
	if (!state || state.until <= now || state.redirect !== input.redirect || state.hash !== await hash(input.state)) throw new ExternalCalendarError("expired");
	const claimed = await db.delete(bookingRules).where(and(eq(bookingRules.key, key), eq(bookingRules.value, row.value))).returning({ key: bookingRules.key });
	if (!claimed.length) throw new ExternalCalendarError("expired");
	const verifier = await open(state.verifier, await integrationKey(env));
	if (!verifier) throw new ExternalCalendarError("unreadable_key");
	const token = await requestToken(await appFor(env, provider), provider, { grant_type: "authorization_code", code: input.code, redirect_uri: input.redirect, ...(provider === "microsoft" ? { code_verifier: verifier } : {}) }, net, now);
	if (!token.refreshToken) throw new ExternalCalendarError("permission");
	await writeValue(db, tokenKey(provider, userId), userId, { sealed: await seal(JSON.stringify(token), await integrationKey(env)), leaseUntil: 0 });
	return state.zone;
}

export async function hasProviderConnection(env: CloudflareEnv, provider: BookingProvider, userId: string) {
	return (await readValues(getDb(env), [tokenKey(provider, userId)])).has(tokenKey(provider, userId));
}

/** A lease prevents two Workers from spending the same rotating refresh token at once. */
export async function providerAccessToken(env: CloudflareEnv, provider: BookingProvider, userId: string, net: ExternalNet = {}, now = Date.now()): Promise<string> {
	const db = getDb(env);
	const key = tokenKey(provider, userId);
	const [row] = await db.select().from(bookingRules).where(eq(bookingRules.key, key)).limit(1);
	if (!row) throw new ExternalCalendarError("reconnect");
	const value = JSON.parse(row.value) as { sealed: string; leaseUntil: number };
	const plain = await open(value.sealed, await integrationKey(env));
	if (!plain) throw new ExternalCalendarError("unreadable_key");
	const tokens = JSON.parse(plain) as ProviderTokens;
	if (tokens.expiresAt > now + 60_000) return tokens.accessToken;
	if (value.leaseUntil > now) throw new ExternalCalendarError("unreachable");
	const lease = JSON.stringify({ ...value, leaseUntil: now + 20_000 });
	const claimed = await db.update(bookingRules).set({ value: lease }).where(and(eq(bookingRules.key, key), eq(bookingRules.value, row.value))).returning({ key: bookingRules.key });
	if (!claimed.length) throw new ExternalCalendarError("unreachable");
	try {
		const token = await requestToken(await appFor(env, provider), provider, { grant_type: "refresh_token", refresh_token: tokens.refreshToken }, net, now);
		const replacement = JSON.stringify({ sealed: await seal(JSON.stringify(token), await integrationKey(env)), leaseUntil: 0 });
		const saved = await db.update(bookingRules).set({ value: replacement, updatedAt: new Date(now) }).where(and(eq(bookingRules.key, key), eq(bookingRules.value, lease))).returning({ key: bookingRules.key });
		if (!saved.length) throw new ExternalCalendarError("reconnect");
		return token.accessToken;
	} catch (failure) {
		await db.update(bookingRules).set({ value: row.value }).where(and(eq(bookingRules.key, key), eq(bookingRules.value, lease)));
		throw failure;
	}
}

export const disconnectProvider = (env: CloudflareEnv, provider: BookingProvider, userId: string) => getDb(env).delete(bookingRules).where(eq(bookingRules.key, tokenKey(provider, userId)));

/** Fixed API origin: provider pagination is checked separately before entering this function. */
export async function providerApi(env: CloudflareEnv, provider: BookingProvider, userId: string, path: string, init: { method: string; body?: unknown }, net: ExternalNet = {}) {
	if (!path.startsWith("/") || path.startsWith("//")) throw new ExternalCalendarError("unreachable");
	const access = await providerAccessToken(env, provider, userId, net);
	const origin = provider === "microsoft" ? "https://graph.microsoft.com/v1.0" : "https://api.zoom.us/v2";
	const response = await (net.fetch ?? fetch)(`${origin}${path}`, { method: init.method, redirect: "error", signal: AbortSignal.timeout(8_000), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", ...(provider === "microsoft" ? { Prefer: 'outlook.timezone="UTC"' } : {}) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) }).catch(() => { throw new ExternalCalendarError("unreachable"); });
	if (response.status === 401) throw new ExternalCalendarError("reconnect");
	if (response.status === 403) throw new ExternalCalendarError("permission");
	return response;
}
