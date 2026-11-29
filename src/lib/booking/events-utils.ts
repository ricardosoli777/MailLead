/** The tags booking events leave on a contact. Each one says where the person stands, so it replaces its opposites. */
export type BookingEventKind = "created" | "rescheduled" | "canceled" | "declined" | "no_show" | "completed" | "paid";

export const BOOKING_MADE_TAG = "reserva-feita";
const MOVED = "reserva-remarcada";
const CANCELED = "reserva-cancelada";
const ABSENT = "reserva-faltou";
const DONE = "reserva-concluida";

export const BOOKING_EVENT_TAGS: Record<BookingEventKind, { tag: string; clears: string[] }> = {
	paid: { tag: "agendou-pago", clears: ["pagamento-pendente"] },
	created: { tag: BOOKING_MADE_TAG, clears: [MOVED, CANCELED, ABSENT, DONE] },
	rescheduled: { tag: MOVED, clears: [] },
	canceled: { tag: CANCELED, clears: [BOOKING_MADE_TAG, MOVED] },
	// Turned down by the owner: no "canceled" tag, so nobody is invited back to what was refused.
	declined: { tag: "", clears: [BOOKING_MADE_TAG, MOVED] },
	no_show: { tag: ABSENT, clears: [BOOKING_MADE_TAG, MOVED, DONE] },
	completed: { tag: DONE, clears: [BOOKING_MADE_TAG, MOVED, ABSENT] },
};

/** Waited after the meeting ends, so the owner can mark an absence first. */
export const COMPLETED_AFTER_HOURS = 24;
export const doneKey = (bookingId: string) => `${bookingId}|d`;
