import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { addVote, findPoll, pollVotes } from "@/lib/booking/polls";
import { readVote, tally } from "@/lib/booking/polls-utils";
import { getEnv } from "@/lib/cloudflare";
import type { PollRouteContext } from "./types";

const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const notFound = () => NextResponse.json({ error: "Poll not found" }, { status: 404, headers: noStore });

/** The link is the whole authorisation. Visitors see counts, never who else answered. */
export async function GET(_request: Request, { params }: PollRouteContext) {
	const db = getDb(getEnv());
	const poll = await findPoll(db, (await params).id);
	if (!poll) return notFound();
	const votes = await pollVotes(db, poll);
	const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, poll.userId)).limit(1);
	return NextResponse.json({
		poll: { title: poll.title, description: poll.description, durationMinutes: poll.durationMinutes, options: poll.options, closed: poll.closed, chosen: poll.chosen, hostName: host?.name ?? "", counts: tally(poll.options, votes), answers: votes.length },
	}, { headers: noStore });
}

export async function POST(request: Request, { params }: PollRouteContext) {
	const env = getEnv();
	if (!(await allowBookingAttempt(env, request))) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
	const db = getDb(env);
	const poll = await findPoll(db, (await params).id);
	if (!poll) return notFound();
	const vote = readVote(await request.json().catch(() => null), poll);
	if (!vote) return NextResponse.json({ error: "Enter your name" }, { status: 400 });
	const result = await addVote(db, poll, vote);
	return result === "saved" ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result }, { status: 409 });
}
