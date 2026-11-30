/**
 * Public capture form (I1). External pages may post to it, so there is no session and no Origin check.
 * GET only shows the form.
 */
import { after } from "next/server";
import { turnstileSiteKey, verifyTurnstileToken } from "@/lib/auth/turnstile";
import { joinDialPhone } from "@/lib/forms/countries";
import { fieldType } from "@/lib/forms/fields";
import { whatsappNotice, WHATSAPP_NOTICE_VERSION } from "@/lib/forms/whatsapp-notice";
import { readPosted } from "@/lib/forms/html";
import { getEnv } from "@/lib/cloudflare";
import { getForm, submitForm } from "@/lib/marketing/capture";
import { checkInboxPage, formPage, notFoundPage, subscribedPage } from "@/lib/marketing/capture-page";
import { overLimit, readSmallBody } from "@/lib/marketing/capture-public";
import { checkMailDomain } from "@/lib/marketing/domain-check";
import { alertNewLead } from "@/lib/lead-alert-send";
import { sendConfirmationMail } from "@/lib/marketing/run";

type Context = { params: Promise<{ id: string }> };

async function load({ params }: Context) {
	const env = getEnv();
	const db = env.MARKETING_DB;
	const form = db ? await getForm(db, (await params).id) : null;
	// The widget needs the public key and the check needs the secret: with only one, neither is used.
	const siteKey = env.TURNSTILE_SECRET_KEY ? turnstileSiteKey(env) : undefined;
	return form ? { env, db: db!, form, siteKey } : null;
}

export async function GET(_request: Request, context: Context) {
	const found = await load(context);
	return found ? formPage(found.form, { siteKey: found.siteKey }) : notFoundPage();
}

export async function POST(request: Request, context: Context) {
	const found = await load(context);
	if (!found) return notFoundPage();
	const { env, db, form, siteKey } = found;
	if (await overLimit(env, request, "form")) return new Response("Too many requests", { status: 429 });
	const body = await readSmallBody(request);
	if (body === null) return new Response("Payload too large", { status: 413 });
	const data = new URLSearchParams(body);
	const fields = readPosted(form.fields, data);
	const phone = joinDialPhone(data.get("ddi.whatsapp_phone"), data.get("whatsapp_phone") ?? "");
	const phoneNotice = !!form.whatsappText && data.get("whatsapp_notice") === WHATSAPP_NOTICE_VERSION;
	const input = { email: data.get("email") ?? "", name: data.get("name") ?? "", fields, phone, whatsapp: phone && (phoneNotice || data.get("whatsapp_ok")) ? phone : undefined };
	// Only a program fills the hidden field. It gets the usual answer and nothing happens.
	if (data.get("website")) return form.doubleOptIn ? checkInboxPage() : subscribedPage();
	// A snippet on another site carries no token: the person finishes here, where the widget is.
	if (siteKey && !(await verifyTurnstileToken(env, request, data.get("cf-turnstile-response"), "capture"))) {
		return formPage(form, { ...input, siteKey, error: "Confirme que você não é um robô." });
	}
	const result = await submitForm(db, phoneNotice ? {...form,whatsappText:whatsappNotice(form.whatsappText)} : form, input, {
		sendConfirmation: (email, _name, token) => sendConfirmationMail(env, db, email, form.name, token, [["form", form.id], ["list", form.listId]]),
		checkDomain: checkMailDomain,
	});
	if (!result.ok) return formPage(form, { ...input, siteKey, error: result.error, status: 422 });
	// Sent after the answer, so the visitor never waits for the owner's phone.
	after(() => alertNewLead(env, db, { origin: `Formulário: ${form.name}${result.confirm ? " (aguardando confirmação)" : ""}`, name: input.name, email: input.email, phone: phone || String(fields[form.fields.find((field) => fieldType(field) === "phone")?.key ?? ""] ?? "") }));
	return result.confirm ? checkInboxPage() : subscribedPage();
}
