export type HomeBooking = { id: string; title: string; startsAt: string };

export type HomeEvent = { id: string; title: string; description: string; startsAt: Date; createdAt: Date };

export type BookingHome = {
	next7Days: number;
	received30Days: number;
	upcoming: HomeBooking[];
	types: number;
	activeTypes: number;
	username: string | null;
};
