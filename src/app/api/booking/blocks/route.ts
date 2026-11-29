import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { getBlocks, saveBlocks } from "@/lib/booking/guards";
import { MAX_BLOCKS, readBlocks } from "@/lib/booking/guards-utils";

/** E-mails, domains and phones that cannot book with this user. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	return NextResponse.json({ blocks: await getBlocks(getDb(env), user.id) });
}

export async function PUT(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = await request.json().catch(() => null) as { blocks?: unknown } | null;
	const blocks = readBlocks(body?.blocks);
	if (Array.isArray(body?.blocks) && body.blocks.length > MAX_BLOCKS) return NextResponse.json({ error: "Too many entries" }, { status: 400 });
	await saveBlocks(getDb(env), user.id, blocks);
	return NextResponse.json({ blocks });
}
