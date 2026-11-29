export type ExternalDisplayEvent = {
	id: string; title: string; startsAt: string; endsAt: string; location: string;
	sourceId: string; sourceName: string; sourceUrl?: string; allDay?: boolean; blocksTime?: boolean;
};
export type ExternalDisplayCalendar = { id: string; name: string; kind: string; error: boolean; limited: boolean };
