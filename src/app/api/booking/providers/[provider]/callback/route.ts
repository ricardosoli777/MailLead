import { NextResponse } from "next/server";
import { finishProviderConnect, providerRedirect } from "@/lib/booking/provider-oauth";
import { providerSession, type ProviderRouteParams } from "@/lib/booking/provider-session";
import { saveMicrosoftCalendar } from "@/lib/booking/external";
import { ExternalCalendarError } from "@/lib/booking/external-utils";

export async function GET(request: Request, route: ProviderRouteParams) {
	const { env, user, provider, error } = await providerSession(request, route);
	if (error) return error;
	const url = new URL(request.url);
	const back = (result: string) => NextResponse.redirect(new URL(`/calendar/connections?${provider}=${result}`, url.origin));
	const code = url.searchParams.get("code");
	if (!code) return back("denied");
	try {
		const zone = await finishProviderConnect(env, provider, user.id, { code, state: url.searchParams.get("state") ?? "", redirect: providerRedirect(env, url.origin, provider) });
		if (provider === "microsoft") await saveMicrosoftCalendar(env, user.id, zone);
		return back("ok");
	} catch (failure) {
		return back(failure instanceof ExternalCalendarError ? failure.code : "unreachable");
	}
}
