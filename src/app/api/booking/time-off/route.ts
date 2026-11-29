import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getTimeOff, saveTimeOff } from "@/lib/booking/rules";
import { readTimeOff } from "@/lib/booking/rules-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** The signed-in user's days off. They close every booking type the user hosts. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	return calendarAccessError(user) ?? NextResponse.json({ periods: await getTimeOff(getDb(env), [user.id]) });
}

export async function PUT(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = (await request.json().catch(() => null)) as { periods?: unknown } | null;
	const periods = readTimeOff(body?.periods);
	if (!periods) return NextResponse.json({ error: "Check the dates." }, { status: 400 });
	await saveTimeOff(getDb(env), user.id, periods);
	return NextResponse.json({ periods });
}
