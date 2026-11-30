import { formatBookingWhen, renderBookingTemplate } from "./confirmation-utils";
import type { BookingNoticeKind, BookingNotify } from "./notify-types";

/** Minutes before the meeting a reminder can go out. */
export const REMINDER_OPTIONS = [15, 30, 60, 120, 240, 720, 1440, 2880, 10080];
export const FOLLOW_UP_OPTIONS = [0, 1, 2, 4, 24, 48, 72];
export const MAX_REMINDERS = 3;
export const FOLLOW_UP_SUBJECT_MAX = 200;
export const FOLLOW_UP_BODY_MAX = 5000;
export const FOLLOW_UP_PLACEHOLDERS = ["guestName", "eventName", "hostName", "when"] as const;
export const BOOKING_EMAIL_PLACEHOLDERS = ["guestName", "eventName", "hostName", "when", "location", "reason", "manageLink"] as const;
export const REMINDER_SUBJECT_MAX = 200;
export const REMINDER_BODY_MAX = 5000;
export const NOTICE_SUBJECT_MAX = 200;
export const NOTICE_BODY_MAX = 5000;

const NOTICE_KINDS: BookingNoticeKind[] = ["canceled", "rescheduled", "declined", "pending"];
export const DEFAULT_NOTIFY: BookingNotify = { reminders: [1440, 60], reminderSubject: "", reminderBody: "", followUpHours: 0, followUpSubject: "", followUpBody: "", notices: { canceled: { subject: "", body: "" }, rescheduled: { subject: "", body: "" }, declined: { subject: "", body: "" }, pending: { subject: "", body: "" } } };

/** Anything unknown falls back to that part's default. */
export function readNotify(input: unknown): BookingNotify {
	const value = (input ?? {}) as Record<string, unknown>;
	const reminders = Array.isArray(value.reminders)
		? [...new Set(value.reminders.filter((minutes): minutes is number => REMINDER_OPTIONS.includes(minutes as number)))].sort((a, b) => b - a).slice(0, MAX_REMINDERS)
		: DEFAULT_NOTIFY.reminders;
	const text = (field: unknown, max: number) => (typeof field === "string" ? field.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
	const rawNotices = value.notices && typeof value.notices === "object" ? value.notices as Record<string, unknown> : {};
	const notices = Object.fromEntries(NOTICE_KINDS.map((kind) => {
		const template = rawNotices[kind] && typeof rawNotices[kind] === "object" ? rawNotices[kind] as Record<string, unknown> : {};
		return [kind, { subject: text(template.subject, NOTICE_SUBJECT_MAX).replace(/[\r\n]+/g, " "), body: text(template.body, NOTICE_BODY_MAX) }];
	})) as BookingNotify["notices"];
	return {
		reminders,
		reminderSubject: text(value.reminderSubject, REMINDER_SUBJECT_MAX).replace(/[\r\n]+/g, " "),
		reminderBody: text(value.reminderBody, REMINDER_BODY_MAX),
		followUpHours: FOLLOW_UP_OPTIONS.includes(value.followUpHours as number) ? (value.followUpHours as number) : 0,
		followUpSubject: text(value.followUpSubject, FOLLOW_UP_SUBJECT_MAX).replace(/\n+/g, " "),
		followUpBody: text(value.followUpBody, FOLLOW_UP_BODY_MAX),
		notices,
	};
}

export type ReminderBooking = { id: string; startsAt: Date; endsAt: Date; updatedAt: Date };

/**
 * The reminder to send now, if any. One per run: when the job was late, only the nearest one goes, and a reminder
 * whose moment came before the booking was made (or last moved) is skipped.
 */
export function dueReminder(booking: ReminderBooking, reminders: number[], now: Date): number | null {
	const start = booking.startsAt.getTime();
	if (now.getTime() >= start) return null;
	const sorted = [...reminders].sort((a, b) => a - b);
	for (let index = 0; index < sorted.length; index++) {
		const due = start - sorted[index] * 60_000;
		if (now.getTime() < due) continue;
		// Past this one's moment: the nearer ones are not due yet, so this is the nearest due one.
		return booking.updatedAt.getTime() < due ? sorted[index] : null;
	}
	return null;
}

/** The follow-up goes once, within a day of its moment. */
export function followUpDue(booking: ReminderBooking, hours: number, now: Date): boolean {
	if (!hours) return false;
	const due = booking.endsAt.getTime() + hours * 3_600_000;
	return now.getTime() >= due && now.getTime() < due + 86_400_000;
}

export const reminderKey = (booking: { id: string; startsAt: Date }, minutes: number) => `${booking.id}|r|${minutes}|${Math.floor(booking.startsAt.getTime() / 1000)}`;
export const followUpKey = (booking: { id: string }) => `${booking.id}|f`;

type Content = { locale: string; eventName: string; hostName: string; guestName: string; location: string; startsAt: Date; endsAt: Date; timeZone: string };

/** Built-in and free of anything the guest typed: the address was never verified. */
export function buildReminder(content: Content, notify: BookingNotify = DEFAULT_NOTIFY): { subject: string; text: string } {
	const when = formatBookingWhen(content.startsAt, content.endsAt, content.timeZone, content.locale);
	const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
	const fallback = content.locale.toLowerCase().startsWith("pt") ? {
			subject: oneLine(`Lembrete: ${content.eventName} com ${content.hostName}`),
			text: ["Olá!", "", `Lembrete do seu agendamento: ${content.eventName} com ${content.hostName}.`, "", `Quando: ${when}`, ...(content.location ? [`Onde: ${content.location}`] : []), "", "Para remarcar ou cancelar, use o link do e-mail de confirmação."].join("\n"),
	} : {
		subject: oneLine(`Reminder: ${content.eventName} with ${content.hostName}`),
		text: ["Hello,", "", `A reminder of your booking: ${content.eventName} with ${content.hostName}.`, "", `When: ${when}`, ...(content.location ? [`Where: ${content.location}`] : []), "", "To reschedule or cancel, use the link in the confirmation e-mail."].join("\n"),
	};
	const values = { guestName: content.guestName.replace(/\s+/g, " ").trim(), eventName: content.eventName, hostName: content.hostName, when, location: content.location, reason: "", manageLink: "" };
	const subject = renderBookingTemplate(notify.reminderSubject || fallback.subject, values).replace(/[\r\n]+/g, " ").trim();
	return { subject: subject || fallback.subject, text: renderBookingTemplate(notify.reminderBody || fallback.text, values) };
}

export function defaultFollowUp(locale: string): { subject: string; body: string } {
	return locale.toLowerCase().startsWith("pt")
		? { subject: "Obrigado: {eventName} com {hostName}", body: "Olá, {guestName}!\n\nObrigado pela reunião {eventName}.\n\nSe quiser marcar de novo, responda este e-mail." }
		: { subject: "Thank you: {eventName} with {hostName}", body: "Hi {guestName},\n\nthank you for {eventName}.\n\nReply to this e-mail if you would like to meet again." };
}

/** The owner's text, or the built-in one where left empty. */
export function buildFollowUp(content: Content, notify: BookingNotify): { subject: string; text: string } {
	const fallback = defaultFollowUp(content.locale);
	const values = { guestName: content.guestName.replace(/\s+/g, " ").trim(), eventName: content.eventName, hostName: content.hostName, when: formatBookingWhen(content.startsAt, content.endsAt, content.timeZone, content.locale) };
	const subject = renderBookingTemplate(notify.followUpSubject || fallback.subject, values).replace(/[\r\n]+/g, " ").trim();
	return { subject: subject || renderBookingTemplate(fallback.subject, values), text: renderBookingTemplate(notify.followUpBody || fallback.body, values) };
}
