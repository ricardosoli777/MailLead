import type { BookingListItem } from "./bookings-types";

/**
 * One CSV cell. What a stranger typed into the public form could start a spreadsheet formula, so those get a
 * leading apostrophe; a phone with its plus sign stays readable.
 */
export function csvCell(value: string): string {
	const safe = /^[=+\-@\t\r]/.test(value) && !/^\+[\d ()-]+$/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
}

export function bookingsCsv(headers: string[], rows: BookingListItem[], statusText: (status: BookingListItem["status"]) => string, when: (iso: string) => string): string {
	const lines = rows.map((row) => [when(row.startsAt), row.eventName, row.guestName, row.guestEmail, row.phone, row.guestEmails.join(", "), statusText(row.status), row.cancelReason, row.details, when(row.createdAt)]);
	// The mark at the start makes Excel read the accents.
	return `﻿${[headers, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n")}`;
}
