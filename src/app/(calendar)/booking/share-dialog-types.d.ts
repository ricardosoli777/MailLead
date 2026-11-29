import type { BookingEvent } from "./types";

export type ShareDialogProps = {
	username: string;
	event: BookingEvent;
	onClose: () => void;
};
