import { formatBookingWhen, renderBookingTemplate } from "./confirmation-utils";
import type { BookingNotify, BookingNoticeKind } from "./notify-types";

export type NoticeContent = {
	kind: "canceled" | "rescheduled" | "declined" | "pending";
	/** Who made the change. */
	by: "guest" | "host";
	/** Who reads this copy. */
	to: "guest" | "host";
	locale: string;
	eventName: string;
	hostName: string;
	guestName: string;
	guestEmail: string;
	location: string;
	startsAt: Date;
	endsAt: Date;
	timeZone: string;
	reason: string;
	manageLink?: string;
};

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

function buildDecision(content: NoticeContent, portuguese: boolean, when: string): { subject: string; text: string } {
	const pending = content.kind === "pending";
	if (content.to === "host") {
		return {
			subject: oneLine(portuguese ? `Aguardando aprovação: ${content.eventName} - ${content.guestName}` : `Awaiting approval: ${content.eventName} - ${content.guestName}`),
			text: [portuguese ? `${oneLine(content.guestName)} (${content.guestEmail}) pediu ${content.eventName}.` : `${oneLine(content.guestName)} (${content.guestEmail}) asked for ${content.eventName}.`, `${portuguese ? "Quando" : "When"}: ${when}`, "", portuguese ? "Aprove ou recuse em Calendário > Reservas > Aguardando." : "Approve or decline in Calendar > Bookings > Awaiting."].join("\n"),
		};
	}
	const subject = oneLine(portuguese
		? `${pending ? "Pedido recebido" : "Não confirmado"}: ${content.eventName} com ${content.hostName}`
		: `${pending ? "Request received" : "Not confirmed"}: ${content.eventName} with ${content.hostName}`);
	const lines = portuguese
		? ["Olá!", "", pending ? `Recebemos seu pedido de ${content.eventName} com ${content.hostName}. Você recebe outro e-mail quando for confirmado.` : `Não foi possível confirmar ${content.eventName} com ${content.hostName}.`, `${pending ? "Horário pedido" : "Era em"}: ${when}`, !pending && content.reason ? `Motivo: ${oneLine(content.reason)}` : ""]
		: ["Hello,", "", pending ? `We received your request for ${content.eventName} with ${content.hostName}. You will get another e-mail once it is confirmed.` : `${content.eventName} with ${content.hostName} could not be confirmed.`, `${pending ? "Requested time" : "It was on"}: ${when}`, !pending && content.reason ? `Reason: ${oneLine(content.reason)}` : ""];
	return { subject, text: lines.filter((line, index) => line || index === 1).join("\n") };
}

/** The line added to a confirmation: where the guest moves or cancels the meeting. */
export function manageLine(link: string, locale: string): string {
	return locale.toLowerCase().startsWith("pt") ? `Remarcar ou cancelar: ${link}` : `Reschedule or cancel: ${link}`;
}

/**
 * The mail about a change. What the guest typed (name, reason) reaches only the host: mail to the guest's address
 * carries nothing a stranger could have written, because nobody proved that address is theirs.
 */
export function buildNotice(content: NoticeContent, notify?: BookingNotify): { subject: string; text: string } {
	const portuguese = content.locale.toLowerCase().startsWith("pt");
	const when = formatBookingWhen(content.startsAt, content.endsAt, content.timeZone, content.locale);
	const fallback = content.kind === "pending" || content.kind === "declined"
		? buildDecision(content, portuguese, when)
		: buildChange(content, portuguese, when);
	if (content.to !== "guest" || !notify) return fallback;
	const template = notify.notices[content.kind as BookingNoticeKind];
	if (!template?.subject && !template?.body) return fallback;
	const values = {
		guestName: oneLine(content.guestName),
		eventName: content.eventName,
		hostName: content.hostName,
		when,
		location: content.location,
		reason: content.by === "host" ? oneLine(content.reason) : "",
		manageLink: content.manageLink ?? "",
	};
	const subject = oneLine(renderBookingTemplate(template.subject || fallback.subject, values)) || fallback.subject;
	let text = renderBookingTemplate(template.body || fallback.text, values);
	if (content.kind === "rescheduled" && content.manageLink && !template.body.includes("{manageLink}")) text += `\n\n${manageLine(content.manageLink, content.locale)}`;
	return { subject, text };
}

function buildChange(content: NoticeContent, portuguese: boolean, when: string): { subject: string; text: string } {
	const canceled = content.kind === "canceled";
	const subject = oneLine(portuguese
		? `${canceled ? "Cancelado" : "Remarcado"}: ${content.eventName} com ${content.hostName}`
		: `${canceled ? "Canceled" : "Rescheduled"}: ${content.eventName} with ${content.hostName}`);
	if (content.to === "host") {
		const guest = `${oneLine(content.guestName)} (${content.guestEmail})`;
		return {
			subject: oneLine(`${subject} - ${content.guestName}`),
			text: [
				portuguese ? `${guest} ${canceled ? "cancelou" : "remarcou"} ${content.eventName}.` : `${guest} ${canceled ? "canceled" : "rescheduled"} ${content.eventName}.`,
				`${portuguese ? (canceled ? "Era em" : "Novo horário") : canceled ? "It was on" : "New time"}: ${when}`,
				content.reason ? `${portuguese ? "Motivo" : "Reason"}: ${oneLine(content.reason)}` : "",
			].filter(Boolean).join("\n"),
		};
	}
	const text = portuguese
		? [
			"Olá!",
			"",
			canceled ? `O agendamento ${content.eventName} com ${content.hostName} foi cancelado.` : `O agendamento ${content.eventName} com ${content.hostName} mudou de horário.`,
			`${canceled ? "Era em" : "Novo horário"}: ${when}`,
			content.by === "host" && content.reason ? `Motivo: ${oneLine(content.reason)}` : "",
		]
		: [
			"Hello,",
			"",
			canceled ? `Your booking ${content.eventName} with ${content.hostName} was canceled.` : `Your booking ${content.eventName} with ${content.hostName} has a new time.`,
			`${canceled ? "It was on" : "New time"}: ${when}`,
			content.by === "host" && content.reason ? `Reason: ${oneLine(content.reason)}` : "",
		];
	if (content.manageLink && !canceled) text.push("", manageLine(content.manageLink, content.locale));
	return { subject, text: text.filter((line, index) => line || text[index - 1]).join("\n") };
}
