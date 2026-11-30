import type { Booking } from "./bookings-types";

/**
 * A booking as it leaves the app, by webhook, API or assistant. Listed field by field, so the hash of the guest's
 * secret link, the calendar ids and the typed answers never travel by accident.
 */
export function publicBooking(booking: Booking) {
	return {
		id: booking.id,
		typeId: booking.eventId,
		typeName: booking.eventName,
		status: booking.status,
		startsAt: booking.startsAt.toISOString(),
		endsAt: booking.endsAt.toISOString(),
		timeZone: booking.timeZone,
		location: booking.location,
		guest: { name: booking.guestName, email: booking.guestEmail, phone: booking.phone },
		cancelReason: booking.cancelReason,
		createdAt: booking.createdAt.toISOString(),
	};
}
