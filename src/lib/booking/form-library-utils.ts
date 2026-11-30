import { readIntake } from "./intake-utils";
import { readBookingPrice } from "./payments/utils";
import { parseConfirmationTemplateInput } from "./confirmation-utils";
import type { CalendarForm } from "./form-library-types";

export function readCalendarForm(input: unknown, id: string): CalendarForm {
	const value = (input ?? {}) as Record<string, unknown>;
	const text = (key: string, max: number) => typeof value[key] === "string" ? (value[key] as string).trim().slice(0, max) : "";
	const name = text("name", 100);
	if (!name) throw new Error("Dê um nome ao formulário.");
	const confirmation = parseConfirmationTemplateInput(value);
	if (!confirmation) throw new Error("Confira o assunto e o texto da confirmação.");
	const thankYouUrl = text("thankYouUrl", 2000);
	if (thankYouUrl) {
		let url: URL;
		try { url = new URL(thankYouUrl); } catch { throw new Error("Informe uma URL completa para a página de obrigado."); }
		if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("Use uma URL http ou https para a página de obrigado.");
	}
	const payment = readBookingPrice(value.payment);
	if (value.payment && !payment) throw new Error("Confira o valor e a moeda da cobrança.");
	return { id, name, intake: readIntake(value.intake), payment, confirmationSubject: confirmation.subject, confirmationBody: confirmation.body, thankYouUrl, listId: text("listId", 80), tags: text("tags", 400), consentText: text("consentText", 500), doubleOptIn: value.doubleOptIn === true, campaignId: text("campaignId", 80) };
}
