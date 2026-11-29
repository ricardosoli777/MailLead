import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { addExternalCalendar, listExternalCalendars, removeExternalCalendar, updateExternalCalendar } from "@/lib/booking/external";
import { ExternalCalendarError } from "@/lib/booking/external-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** The owner's external calendars. The links go in and never come back out. */
async function session(request: Request, mutation: boolean) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user };
}

const idOf = (request: Request) => new URL(request.url).searchParams.get("id") ?? "";

export async function GET(request: Request) {
	const { env, user, error } = await session(request, false);
	if (error) return error;
	return NextResponse.json({ calendars: await listExternalCalendars(env, user.id) });
}

export async function POST(request: Request) {
	const { env, user, error } = await session(request, true);
	if (error) return error;
	const body = await request.json().catch(() => null) as { url?: unknown; name?: unknown; zone?: unknown; onError?: unknown; kind?: unknown; username?: unknown; password?: unknown } | null;
	try {
		return NextResponse.json({ calendar: await addExternalCalendar(env, user.id, { url: body?.url, name: body?.name, zone: body?.zone, onError: body?.onError, kind: body?.kind, username: body?.username, password: body?.password }) });
	} catch (failure) {
		if (failure instanceof ExternalCalendarError) return NextResponse.json({ error: failure.code }, { status: 400 });
		throw failure;
	}
}

export async function PATCH(request: Request) {
	const { env, user, error } = await session(request, true);
	if (error) return error;
	const body = await request.json().catch(() => null) as { onError?: unknown; refresh?: unknown } | null;
	const calendar = await updateExternalCalendar(env, user.id, idOf(request), { onError: body?.onError, refresh: body?.refresh === true });
	return calendar ? NextResponse.json({ calendar }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(request: Request) {
	const { env, user, error } = await session(request, true);
	if (error) return error;
	return (await removeExternalCalendar(env, user.id, idOf(request))) ? NextResponse.json({ done: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
