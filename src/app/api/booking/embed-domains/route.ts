import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getEmbedDomains, saveEmbedDomains } from "@/lib/booking/embed-domains";
import { MAX_EMBED_DOMAINS, readDomains } from "@/lib/booking/embed-domains-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";

export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	return NextResponse.json({ domains: await getEmbedDomains(getDb(env), user.id) });
}

export async function PUT(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = await request.json().catch(() => null) as { domains?: unknown } | null;
	const domains = readDomains(body?.domains);
	if (!domains) return NextResponse.json({ error: `Use one site per line, like example.com, up to ${MAX_EMBED_DOMAINS}.` }, { status: 400 });
	await saveEmbedDomains(getDb(env), user.id, domains);
	return NextResponse.json({ domains });
}
