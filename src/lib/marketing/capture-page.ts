/** The public pages and the mail of the double opt-in flow. */
import { fullNameField } from "@/lib/forms/fields";
import { fieldHtml, phoneHtml } from "@/lib/forms/html";
import type { CaptureForm, FormAnswers } from "./capture-types";
import { esc, page } from "./unsubscribe-page";

export function formPage(form: CaptureForm, options: { email?: string; name?: string; fields?: FormAnswers; whatsapp?: string; phone?: string; error?: string; siteKey?: string; status?: number } = {}): Response {
	const captcha = options.siteKey
		? `<div class="cf-turnstile" data-sitekey="${esc(options.siteKey)}" data-action="capture" style="margin-top:12px"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`
		: "";
	const fullName = fullNameField(form.fields);
	const nameLabel = esc(fullName?.label ?? "Seu nome");
	return page(`<h1>${esc(form.name)}</h1>${options.error ? `<p role="alert"><strong>${esc(options.error)}</strong></p>` : ""}<form method="post">
<input name="name" placeholder="${nameLabel}" aria-label="${nameLabel}" maxlength="120" autocomplete="name"${fullName?.required ? " required" : ""} value="${esc(options.name ?? "")}">
<input name="email" type="email" placeholder="Seu e-mail" aria-label="Seu e-mail" maxlength="254" autocomplete="email" required value="${esc(options.email ?? "")}">
${form.fields.map((field) => `${fieldHtml(field, options.fields)}\n`).join("")}<div class="trap" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
${form.whatsappText ? `${phoneHtml("whatsapp_phone", "ddi.whatsapp_phone", "WhatsApp com DDD", !!form.whatsappAnyCountry, options.phone ?? "")}\n<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;text-align:left"><input type="checkbox" name="whatsapp_ok" value="1" style="width:auto;margin-top:2px"${options.whatsapp !== undefined ? " checked" : ""}> <span>${esc(form.whatsappText)}</span></label>\n` : ""}<p style="font-size:13px">${esc(form.consentText)}</p>${captcha}<button class="primary">${esc(form.button)}</button></form>`, options.status ?? 200, form.name);
}

export const notFoundPage = () => page("<h1>Endereço não encontrado</h1><p>Este formulário ou link não existe mais.</p>", 404, "Não encontrado");

export const subscribedPage = () => page("<h1>Cadastro recebido</h1><p>Obrigado.</p>", 200, "Cadastro");

export const checkInboxPage = () => page("<h1>Confira seu e-mail</h1><p>Enviamos um link para confirmar. Sem a confirmação você não recebe nada. Veja também a caixa de spam.</p>", 200, "Confirme seu e-mail");

/** A button, not the link itself, confirms: security scanners open the links in mail. */
export const confirmPage = () => page('<h1>Confirmar inscrição</h1><p>Clique no botão para começar a receber.</p><form method="post"><button class="primary">Confirmar</button></form>', 200, "Confirmar inscrição");

export const confirmedPage = () => page("<h1>Inscrição confirmada</h1><p>Pronto. Você pode sair quando quiser pelo link no fim de cada mensagem.</p>", 200, "Inscrição confirmada");

export { confirmationMessage } from "./confirmation-utils";
