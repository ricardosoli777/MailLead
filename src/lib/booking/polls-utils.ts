/** Pure rules of the meeting time poll: what is accepted and how votes are counted. */
import type { Poll, PollInput, PollVote } from "./polls-types";

export const MAX_POLLS = 30;
export const MAX_VOTES = 50;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 20;
export const MAX_NAME = 80;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

const validZone = (zone: string) => {
	try {
		new Intl.DateTimeFormat("en", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
};

/** Null when something is missing; past and repeated times are dropped before counting. */
export function readPollInput(input: unknown, now = Date.now()): PollInput | null {
	const body = (input ?? {}) as Record<string, unknown>;
	const title = text(body.title, 120);
	const duration = Number(body.durationMinutes);
	if (!title || !Number.isInteger(duration) || duration < 5 || duration > 480 || !Array.isArray(body.options) || body.options.length > 100) return null;
	const times = body.options.map((value) => (typeof value === "string" ? Date.parse(value) : Number.NaN)).filter((time) => time > now);
	const options = [...new Set(times)].sort((a, b) => a - b).map((time) => new Date(time).toISOString());
	if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) return null;
	const zone = text(body.timeZone, 80);
	return { title, description: text(body.description, 1000), durationMinutes: duration, timeZone: zone && validZone(zone) ? zone : "UTC", options };
}

/** Only times the poll offers are kept. Choosing none is a valid answer ("none works for me"). */
export function readVote(input: unknown, poll: Pick<Poll, "options">): { name: string; choices: string[] } | null {
	const body = (input ?? {}) as Record<string, unknown>;
	const name = text(body.name, MAX_NAME);
	if (!name || !Array.isArray(body.choices)) return null;
	const picked = new Set(body.choices);
	return { name, choices: poll.options.filter((option) => picked.has(option)) };
}

export function tally(options: string[], votes: Pick<PollVote, "choices">[]): Record<string, number> {
	return Object.fromEntries(options.map((option) => [option, votes.filter((vote) => vote.choices.includes(option)).length]));
}
