import type { BookingTimeRange } from "./types";

/** One date with its own hours, replacing the weekly ones; no ranges closes it. */
export type SpecificDate = { date: string; ranges: BookingTimeRange[] };

/** Weekly hours kept under a name, to be used by several booking types. */
export type SavedSchedule = { id: string; name: string; weekdays: number[]; timeRanges: BookingTimeRange[] };
