export type Poll = {
	id: string;
	title: string;
	description: string;
	durationMinutes: number;
	timeZone: string;
	/** Start of each proposed time, ISO, earliest first. */
	options: string[];
	closed: boolean;
	/** The start the owner picked, or null. */
	chosen: string | null;
	createdAt: string;
};

export type PollInput = Pick<Poll, "title" | "description" | "durationMinutes" | "timeZone" | "options">;

/** `choices` are the starts this person can make. */
export type PollVote = { id: string; name: string; choices: string[]; createdAt: string };

export type OwnedPoll = Poll & { votes: PollVote[] };
