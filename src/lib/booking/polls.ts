/**
 * Meeting time polls, kept in booking_rules so no migration is needed. Each vote is its own row, so two people
 * answering at once cannot erase each other. A voter leaves a name and nothing else.
 */
import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingRules, calendarEvents } from "@/db/schema";
import { escapeLike, LIKE_ESCAPE } from "@/db/sql";
import { newId } from "@/lib/ids";
import { readValues, writeValue } from "./rules";
import type { OwnedPoll, Poll, PollInput, PollVote } from "./polls-types";
import { MAX_POLLS, MAX_VOTES } from "./polls-utils";

type Db = ReturnType<typeof getDb>;
type Stored = Omit<Poll, "id">;

const pollKey = (id: string) => `poll:${id}`;
const votePrefix = (id: string) => `poll-vote:${id}:`;
// One row per decided poll: only whoever creates it may put the meeting in the calendar.
const choiceKey = (id: string) => `poll-choice:${id}`;
const startsWith = (prefix: string) => sql`${bookingRules.key} like ${`${escapeLike(prefix)}%`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}`;
// The id comes from the address bar: anything else never reaches a query.
const validId = (id: string) => /^[A-Za-z0-9_-]{21}$/.test(id);

const rowsStarting = (db: Db, prefix: string, userId: string) =>
	db.select({ key: bookingRules.key, value: bookingRules.value }).from(bookingRules).where(and(eq(bookingRules.userId, userId), startsWith(prefix)));

const asVotes = (rows: { key: string; value: string }[], pollId: string): PollVote[] =>
	rows.filter((row) => row.key.startsWith(votePrefix(pollId)))
		.map((row) => ({ ...(JSON.parse(row.value) as Omit<PollVote, "id">), id: row.key.slice(votePrefix(pollId).length) }))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export async function findPoll(db: Db, id: string): Promise<(Poll & { userId: string }) | null> {
	if (!validId(id)) return null;
	const [row] = await db.select({ userId: bookingRules.userId, value: bookingRules.value }).from(bookingRules).where(eq(bookingRules.key, pollKey(id))).limit(1);
	return row ? { ...(JSON.parse(row.value) as Stored), id, userId: row.userId } : null;
}

export const pollVotes = async (db: Db, poll: { id: string; userId: string }) => asVotes(await rowsStarting(db, votePrefix(poll.id), poll.userId), poll.id);

export async function listPolls(db: Db, userId: string): Promise<OwnedPoll[]> {
	const polls = await rowsStarting(db, "poll:", userId);
	const votes = await rowsStarting(db, "poll-vote:", userId);
	return polls.map((row) => {
		const id = row.key.slice("poll:".length);
		return { ...(JSON.parse(row.value) as Stored), id, votes: asVotes(votes, id) };
	}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Null when the owner already keeps as many as allowed. */
export async function createPoll(db: Db, userId: string, input: PollInput, now = new Date()): Promise<Poll | null> {
	if ((await rowsStarting(db, "poll:", userId)).length >= MAX_POLLS) return null;
	const id = newId();
	const stored: Stored = { ...input, closed: false, chosen: null, createdAt: now.toISOString() };
	await writeValue(db, pollKey(id), userId, stored);
	return { ...stored, id };
}

const savePoll = (db: Db, { id, userId, ...stored }: Poll & { userId: string }) => writeValue(db, pollKey(id), userId, stored);

export async function setPollClosed(db: Db, poll: Poll & { userId: string }, closed: boolean) {
	await savePoll(db, { ...poll, closed, chosen: closed ? poll.chosen : null });
	// Reopening is how the owner takes a decision back.
	if (!closed) await db.delete(bookingRules).where(eq(bookingRules.key, choiceKey(poll.id)));
}

export async function addVote(db: Db, poll: Poll & { userId: string }, vote: { name: string; choices: string[] }): Promise<"saved" | "closed" | "full"> {
	if (poll.closed) return "closed";
	if ((await pollVotes(db, poll)).length >= MAX_VOTES) return "full";
	const key = `${votePrefix(poll.id)}${newId()}`;
	await writeValue(db, key, poll.userId, { ...vote, createdAt: new Date().toISOString() });
	return "saved";
}

export async function removeVote(db: Db, poll: { id: string; userId: string }, voteId: string) {
	const key = `${votePrefix(poll.id)}${voteId}`;
	if ((await readValues(db, [key])).has(key)) await db.delete(bookingRules).where(eq(bookingRules.key, key));
}

/** Calendar events already created from a chosen time stay. */
export async function removePoll(db: Db, poll: { id: string; userId: string }) {
	await db.delete(bookingRules).where(and(eq(bookingRules.userId, poll.userId), startsWith(votePrefix(poll.id))));
	await db.delete(bookingRules).where(eq(bookingRules.key, choiceKey(poll.id)));
	await db.delete(bookingRules).where(eq(bookingRules.key, pollKey(poll.id)));
}

/**
 * Closes the poll on one time and puts it in the owner's calendar. Nobody is e-mailed: voters left no address.
 * The first choice is claimed in the database, so two screens cannot leave two meetings at different times.
 * Choosing the same time again finishes a decision that stopped halfway.
 */
export async function choosePollTime(db: Db, poll: Poll & { userId: string }, start: string): Promise<"saved" | "unknown" | "decided"> {
	if (!poll.options.includes(start)) return "unknown";
	if (poll.chosen) return "decided";
	const key = choiceKey(poll.id);
	const claimed = (await db.insert(bookingRules).values({ key, userId: poll.userId, value: JSON.stringify(start), updatedAt: new Date() }).onConflictDoNothing().returning({ key: bookingRules.key })).length > 0;
	if (!claimed && (await readValues(db, [key])).get(key) !== start) return "decided";
	const startsAt = new Date(start);
	const names = (await pollVotes(db, poll)).filter((vote) => vote.choices.includes(start)).map((vote) => vote.name);
	const meeting = db.insert(calendarEvents).values({
		id: `evt_poll_${poll.id}_${startsAt.getTime()}`, userId: poll.userId, mailboxId: null, title: poll.title,
		description: [poll.description, names.join(", ")].filter(Boolean).join("\n\n"), location: "", attendees: "[]", color: "blue",
		repeat: "none", repeatDays: "[]", repeatAnchorDay: null, repeatInterval: 1, repeatWeekday: null, repeatWeek: null,
		eventSequence: 0, reminderMinutes: null, startsAt, endsAt: new Date(startsAt.getTime() + poll.durationMinutes * 60_000), timeZone: poll.timeZone,
	}).onConflictDoNothing();
	try {
		await meeting;
	} catch (error) {
		// Nothing reached the calendar, so another time may still be chosen.
		if (claimed) await db.delete(bookingRules).where(eq(bookingRules.key, key));
		throw error;
	}
	await savePoll(db, { ...poll, closed: true, chosen: start });
	return "saved";
}
