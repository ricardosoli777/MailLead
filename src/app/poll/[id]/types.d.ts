export type PublicPoll = {
	title: string;
	description: string;
	durationMinutes: number;
	options: string[];
	closed: boolean;
	chosen: string | null;
	hostName: string;
	counts: Record<string, number>;
	answers: number;
};
