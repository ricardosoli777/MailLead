/** Choices a booking type offers beyond its main duration and place. */
export type BookingOptions = {
	/** Other lengths the guest may pick, in minutes. */
	thankYouUrl?: string;
	campaignId?: string;
	durations: number[];
	/** Other places the guest may pick. */
	locations: string[];
	/** With several hosts: each booking goes to one free host instead of all of them. */
	rotate?: boolean;
	/** People per time; above 1 it is a group meeting. */
	seats: number;
	/** Whether the guest may add other e-mails. */
	guests: boolean;
	/** A Google Meet link for each booking, when the owner has Google connected. */
	meet: boolean;
	/** Other generated video links; mutually exclusive with Meet. */
	video?: "teams" | "zoom";
	/** A break inside the working hours, in the type's own time zone: no time is offered while it lasts. */
	lunch?: { start: string; end: string };
	payment?: import("./payments/types").BookingPrice;
};
