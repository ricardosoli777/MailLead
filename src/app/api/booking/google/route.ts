import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getGoogleClientId, redirectUri, removeGoogleApp, saveGoogleApp } from "@/lib/booking/google";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

/** The installation's Google OAuth client: only the primary administrator sets it, and the secret never comes back. */
async function session(request: Request, mutation: boolean) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (mutation && !user.isPrimaryAdmin) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user };
}

export async function GET(request: Request) {
	const { env, user, error } = await session(request, false);
	if (error) return error;
	const clientId = await getGoogleClientId(env);
	return NextResponse.json({
		configured: clientId !== null,
		...(user.isPrimaryAdmin ? { admin: { clientId, redirectUri: redirectUri(env, new URL(request.url).origin) } } : {}),
	});
}

export async function PUT(request: Request) {
	const { env, user, error } = await session(request, true);
	if (error) return error;
	const body = await request.json().catch(() => null) as { clientId?: unknown; clientSecret?: unknown } | null;
	return (await saveGoogleApp(env, user.id, body?.clientId, body?.clientSecret))
		? NextResponse.json({ done: true })
		: NextResponse.json({ error: "bad_app" }, { status: 400 });
}

export async function DELETE(request: Request) {
	const { env, error } = await session(request, true);
	if (error) return error;
	await removeGoogleApp(env);
	return NextResponse.json({ done: true });
}
