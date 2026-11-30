import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { applySchedule, getSchedules, saveSchedules, scheduleUsage } from "@/lib/booking/hours";
import { MAX_SCHEDULES, readSchedule } from "@/lib/booking/hours-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { newId } from "@/lib/ids";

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
	return access.error ?? NextResponse.json({ schedules: await getSchedules(access.db, access.user.id), usage: await scheduleUsage(access.db, access.user.id) });
}

/** Creates a schedule, or changes the one named by `id` and the booking types that use it. */
export async function PUT(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
	const input = readSchedule(body);
	if (!input) return NextResponse.json({ error: "Check the name, days and times." }, { status: 400 });
	const schedules = await getSchedules(access.db, access.user.id);
	const existing = typeof body?.id === "string" && body.id ? schedules.find((item) => item.id === body.id) : undefined;
	if (body?.id && !existing) return NextResponse.json({ error: "Schedule not found" }, { status: 404 });
	if (!existing && schedules.length >= MAX_SCHEDULES) return NextResponse.json({ error: "Too many schedules." }, { status: 409 });
	const schedule = { id: existing?.id ?? newId("sch"), ...input };
	const next = existing ? schedules.map((item) => (item.id === schedule.id ? schedule : item)) : [...schedules, schedule];
	await saveSchedules(access.db, access.user.id, next);
	const applied = existing ? await applySchedule(access.db, access.user.id, schedule) : 0;
	return NextResponse.json({ schedules: next, schedule, applied });
}

/** The booking types that used it keep their current hours. */
export async function DELETE(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const id = new URL(request.url).searchParams.get("id");
	const next = (await getSchedules(access.db, access.user.id)).filter((item) => item.id !== id);
	await saveSchedules(access.db, access.user.id, next);
	return NextResponse.json({ schedules: next });
}
