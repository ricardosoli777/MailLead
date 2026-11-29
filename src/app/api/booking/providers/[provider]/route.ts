import { NextResponse } from "next/server";
import { disconnectProvider, hasProviderConnection, providerAccessToken, providerApi, providerRedirect, providerSetup, removeProviderApp, saveProviderApp } from "@/lib/booking/provider-oauth";
import { providerSession, type ProviderRouteParams } from "@/lib/booking/provider-session";
import { removeExternalCalendar, updateExternalCalendar } from "@/lib/booking/external";
import { ExternalCalendarError } from "@/lib/booking/external-utils";

export async function GET(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route);
	if (error) return error;
	const app = await providerSetup(env, provider);
	return NextResponse.json({ configured: !!app, connected: await hasProviderConnection(env, provider, user.id), ...(user.isPrimaryAdmin ? { admin: { ...app, redirectUri: providerRedirect(env, new URL(request.url).origin, provider) } } : {}) });
}

export async function PUT(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route, true);
	if (error) return error;
	if (!user.isPrimaryAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const body = await request.json().catch(() => null);
	return body && await saveProviderApp(env, user.id, provider, body) ? NextResponse.json({ done: true }) : NextResponse.json({ error: "provider_app" }, { status: 400 });
}

export async function DELETE(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route, true);
	if (error) return error;
	if (new URL(request.url).searchParams.get("app") === "true") {
		if (!user.isPrimaryAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
		await removeProviderApp(env, provider);
	} else {
		await disconnectProvider(env, provider, user.id);
		if (provider === "microsoft") await removeExternalCalendar(env, user.id, "microsoft");
	}
	return NextResponse.json({ done: true });
}

export async function POST(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route, true);
	if (error) return error;
	try {
		await providerAccessToken(env, provider, user.id);
		if (provider === "zoom") {
			const response = await providerApi(env, provider, user.id, "/users/me/meetings?page_size=1", { method: "GET" });
			if (!response.ok) return NextResponse.json({ error: "unreachable" }, { status: 400 });
		}
		if (provider === "microsoft") {
			const calendar = await updateExternalCalendar(env, user.id, "microsoft", { refresh: true });
			if (!calendar || calendar.error) return NextResponse.json({ error: calendar?.error ?? "unreachable" }, { status: 400 });
		}
		return NextResponse.json({ done: true });
	} catch (failure) {
		return NextResponse.json({ error: failure instanceof ExternalCalendarError ? failure.code : "unreachable" }, { status: 400 });
	}
}
