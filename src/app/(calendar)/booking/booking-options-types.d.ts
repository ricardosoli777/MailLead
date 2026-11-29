import type { BookingOptions } from "@/lib/booking/options-types";

export type BookingOptionsCardProps = {
	canCharge?: boolean;
	options: BookingOptions;
	/** The type's main length, not offered again as an extra one. */
	durationMinutes: number;
	onChange: (options: BookingOptions) => void;
};
