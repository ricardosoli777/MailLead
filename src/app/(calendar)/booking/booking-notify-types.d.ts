import type { BookingNotify } from "@/lib/booking/notify-types";

export type BookingNotifyCardProps = {
	notify: BookingNotify;
	onChange: (notify: BookingNotify) => void;
};
