import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getTracking, saveTracking } from "@/lib/booking/tracking";
import { readTracking } from "@/lib/booking/tracking-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

async function signedIn(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
	const denied = calendarAccessError(user);
	if (denied) return { error: denied } as const;
	if (request.method !== "GET" && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) } as const;
	return { db: getDb(env), user, error: null } as const;
}

export async function GET(request: Request) {
	const access = await signedIn(request);
	return access.error ?? NextResponse.json({ tracking: await getTracking(access.db, access.user.id) });
}

export async function PUT(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const tracking = readTracking(await request.json().catch(() => null));
	if (!tracking) return NextResponse.json({ error: "Check the identifiers." }, { status: 400 });
	await saveTracking(access.db, access.user.id, tracking);
	return NextResponse.json({ tracking });
}
