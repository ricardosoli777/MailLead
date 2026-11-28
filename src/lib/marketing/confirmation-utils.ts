/**
 * The double opt-in message (R6). The owner writes the words; the confirmation link and the line telling a
 * stranger to ignore it are always added, so no wording can turn it into mail that cannot be refused.
 * Pure, so the editor previews exactly what is sent.
 */
import type { ConfirmationKind, ConfirmationText } from "./confirmation-types";
import { esc } from "./unsubscribe-page";

export const CONFIRMATION_LIMITS = { subject: 150, message: 2000, button: 40 } as const;
export const CONFIRMATION_IGNORE = "Se não foi você, ignore esta mensagem: nada será enviado.";

export const DEFAULT_CONFIRMATION_TEXT: ConfirmationText = {
	subject: "Confirme sua inscrição em {remetente}",
	message: "Olá! Recebemos um pedido para inscrever este e-mail em {remetente}.\n\nPara confirmar sua inscrição, clique no botão abaixo.",
	button: "Confirmar inscrição",
};

export const isConfirmationKind = (value: unknown): value is ConfirmationKind => value === "booking" || value === "form" || value === "list";

/** Text written by an AI never asks for secrets and never carries an address of its own. */
export const unsafeConfirmation = (text: ConfirmationText) => /https?:|www\.|senha|password|dados de acesso|cart[aã]o|cpf/i.test(`${text.subject} ${text.message} ${text.button}`);

/** Empty fields fall back to the standard words. */
export function readConfirmationInput(input: unknown): ConfirmationText {
	const value = (input ?? {}) as { subject?: unknown; message?: unknown; button?: unknown };
	const text = (raw: unknown, key: keyof ConfirmationText) => (typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim().slice(0, CONFIRMATION_LIMITS[key]) : "") || DEFAULT_CONFIRMATION_TEXT[key];
	return { subject: text(value.subject, "subject").replace(/\n+/g, " "), message: text(value.message, "message"), button: text(value.button, "button").replace(/\n+/g, " ") };
}

export function confirmationMessage(sender: string, origin: string, url: string, custom: ConfirmationText = DEFAULT_CONFIRMATION_TEXT) {
	const fill = (value: string) => value.replace(/\{(remetente|origem)\}/g, (_, name: string) => (name === "remetente" ? sender : origin));
	const paragraphs = fill(custom.message).split(/\n{2,}/);
	const button = fill(custom.button);
	return {
		subject: fill(custom.subject).replace(/[\r\n]+/g, " "),
		text: `${paragraphs.join("\n\n")}\n\n${button}:\n${url}\n\n${CONFIRMATION_IGNORE}`,
		html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#202124;max-width:480px;margin:0 auto;padding:24px">${paragraphs.map((paragraph) => `<p>${esc(paragraph).replace(/\n/g, "<br>")}</p>`).join("")}<p><a href="${esc(url)}" style="display:inline-block;background:#0b57d0;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 28px;border-radius:8px">${esc(button)}</a></p><p style="font-size:13px;color:#5f6368">${CONFIRMATION_IGNORE}</p></div>`,
	};
}
