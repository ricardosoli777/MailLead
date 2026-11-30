import type { Booking } from "./bookings-types";

export type BookingQuery = { status?: Booking["status"]; from?: Date; to?: Date; limit: number };
