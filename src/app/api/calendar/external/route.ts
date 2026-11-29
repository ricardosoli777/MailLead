import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { externalCalendarDisplay } from "@/lib/booking/external-display";

export async function GET(request: Request) {
	const env = getEnv(), user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user); if (denied) return denied;
	const params = new URL(request.url).searchParams;
	const from = new Date(params.get("start") ?? ""), to = new Date(params.get("end") ?? "");
	if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 100 * 86_400_000) return NextResponse.json({ error: "Invalid range" }, { status: 400 });
	return NextResponse.json(await externalCalendarDisplay(env, user.id, from, to), { headers: { "Cache-Control": "private, no-store" } });
}
