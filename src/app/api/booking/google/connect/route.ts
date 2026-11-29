import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { ExternalCalendarError } from "@/lib/booking/external-utils";
import { redirectUri, startGoogleConnect } from "@/lib/booking/google";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** Sends the signed-in person to Google's consent screen. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	const url = new URL(request.url);
	try {
		return NextResponse.redirect(await startGoogleConnect(env, user.id, redirectUri(env, url.origin), url.searchParams.get("zone") ?? ""));
	} catch (failure) {
		if (failure instanceof ExternalCalendarError) return NextResponse.redirect(new URL(`/calendar/connections?google=${failure.code}`, url.origin));
		throw failure;
	}
}
