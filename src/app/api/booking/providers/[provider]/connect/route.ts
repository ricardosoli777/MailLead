import { NextResponse } from "next/server";
import { providerRedirect, startProviderConnect } from "@/lib/booking/provider-oauth";
import { providerSession, type ProviderRouteParams } from "@/lib/booking/provider-session";
import { ExternalCalendarError } from "@/lib/booking/external-utils";

export async function GET(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route);
	if (error) return error;
	const url = new URL(request.url);
	try {
		return NextResponse.redirect(await startProviderConnect(env, provider, user.id, providerRedirect(env, url.origin, provider), url.searchParams.get("zone") ?? "UTC"));
	} catch (failure) {
		return NextResponse.redirect(new URL(`/calendar/connections?${provider}=${failure instanceof ExternalCalendarError ? failure.code : "unreachable"}`, url.origin));
	}
}
