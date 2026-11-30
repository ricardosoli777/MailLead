import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { choosePollTime, createPoll, findPoll, listPolls, removePoll, removeVote, setPollClosed } from "@/lib/booking/polls";
import { MAX_POLLS, readPollInput } from "@/lib/booking/polls-utils";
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
	return access.error ?? NextResponse.json({ polls: await listPolls(access.db, access.user.id) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const input = readPollInput(await request.json().catch(() => null));
	if (!input) return NextResponse.json({ error: "Enter a title, a duration and 2 to 20 future times." }, { status: 400 });
	const poll = await createPoll(access.db, access.user.id, input);
	return poll ? NextResponse.json({ poll }) : NextResponse.json({ error: `Keep at most ${MAX_POLLS} polls.` }, { status: 409 });
}

/** `choose` picks the time, `closed` stops or reopens voting, `removeVote` drops one answer. */
export async function PATCH(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const body = (await request.json().catch(() => null)) as { id?: unknown; choose?: unknown; closed?: unknown; removeVote?: unknown } | null;
	const poll = typeof body?.id === "string" ? await findPoll(access.db, body.id) : null;
	if (!poll || poll.userId !== access.user.id) return NextResponse.json({ error: "Poll not found" }, { status: 404 });
	if (typeof body?.choose === "string") {
		const result = await choosePollTime(access.db, poll, body.choose);
		if (result !== "saved") return NextResponse.json({ error: result === "decided" ? "A time was already chosen." : "That time is not in the poll." }, { status: result === "decided" ? 409 : 400 });
	} else if (typeof body?.closed === "boolean") await setPollClosed(access.db, poll, body.closed);
	else if (typeof body?.removeVote === "string") await removeVote(access.db, poll, body.removeVote);
	else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
	return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const poll = await findPoll(access.db, new URL(request.url).searchParams.get("id") ?? "");
	if (!poll || poll.userId !== access.user.id) return NextResponse.json({ error: "Poll not found" }, { status: 404 });
	await removePoll(access.db, poll);
	return NextResponse.json({ ok: true });
}
