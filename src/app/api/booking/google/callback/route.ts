import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { saveGoogleCalendar } from "@/lib/booking/external";
import { ExternalCalendarError } from "@/lib/booking/external-utils";
import { finishGoogleConnect, redirectUri } from "@/lib/booking/google";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** Where Google sends the person back. Only a short code goes to the screen, never anything Google sent. */
export async function GET(request: Request) {
	const env = getEnv();
	const url = new URL(request.url);
	const back = (result: string) => NextResponse.redirect(new URL(`/calendar/connections?google=${result}`, url.origin));
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const code = url.searchParams.get("code");
	if (!code) return back("denied");
	try {
		const { refreshToken, zone } = await finishGoogleConnect(env, user.id, { code, state: url.searchParams.get("state") ?? "", redirect: redirectUri(env, url.origin) });
		const ready = await saveGoogleCalendar(env, user.id, refreshToken, zone);
		return back(ready ? "ok" : "review");
	} catch (failure) {
		if (failure instanceof ExternalCalendarError) return back(failure.code);
		console.error("Google connection failed", failure instanceof Error ? failure.message : String(failure));
		return back("unreachable");
	}
}
