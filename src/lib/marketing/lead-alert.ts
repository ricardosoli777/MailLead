/**
 * Tells the owner about a new sign-up. Public forms start this, so what a stranger typed is cut down
 * and a daily cap keeps a flood from burying the phone or getting the WhatsApp number blocked.
 */
import { readSetting } from "./engine";
import type { Lead, LeadAlertChannels, LeadAlertSettings } from "./lead-alert-types";
import { readPhone } from "./whatsapp";

export const LEAD_ALERT_KEY = "lead_alert";
export const LEAD_ALERT_DAILY_CAP = 50;
const DEFAULT: LeadAlertSettings = { push: true, whatsapp: false, phone: "" };

export const readLeadAlert = async (db: D1Database): Promise<LeadAlertSettings> => ({ ...DEFAULT, ...(await readSetting<LeadAlertSettings>(db, LEAD_ALERT_KEY)) });

export function readLeadAlertInput(input: unknown): LeadAlertSettings | { error: string } {
	const value = (input ?? {}) as Record<string, unknown>;
	const typed = typeof value.phone === "string" ? value.phone.trim().slice(0, 30) : "";
	const phone = typed ? readPhone(typed) : "";
	if (phone === null) return { error: "Confira o número: digite com DDD." };
	if (value.whatsapp === true && !phone) return { error: "Digite o número que vai receber o aviso." };
	return { push: value.push === true, whatsapp: value.whatsapp === true, phone };
}

/** No line breaks and no addresses of sites: the message must not carry a stranger's link to the owner. */
const clean = (value: string, max: number) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/(?:[a-z]+:\/\/|www\.)\S*/gi, "[link]").trim().slice(0, max);

export function leadAlertText(lead: Lead) {
	const name = clean(lead.name, 60) || "Sem nome";
	const origin = clean(lead.origin, 80);
	const lines = ["Novo cadastro no MailLead", origin, `Nome: ${name}`, `E-mail: ${clean(lead.email, 120).replace("[link]", "")}`];
	if (lead.phone) lines.push(`Telefone: ${lead.phone.replace(/[^\d+() -]/g, "").slice(0, 30)}`);
	if (lead.when) lines.push(`Horário: ${lead.when}`);
	// The phone's lock screen shows the push, so it carries only the name and where it came from.
	return { title: "Novo cadastro", body: `${name} · ${origin}`, whatsapp: lines.join("\n") };
}

/** Counts one more alert today; false once the cap is passed. */
async function underCap(db: D1Database, now: number) {
	const key = `lead_alert_count:${new Date(now).toISOString().slice(0, 10)}`;
	await db.prepare("DELETE FROM marketing_settings WHERE key LIKE 'lead_alert_count:%' AND key <> ?").bind(key).run();
	const row = await db.prepare("INSERT INTO marketing_settings (key, value) VALUES (?, '1') ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value").bind(key).first<{ value: string | number }>();
	return Number(row?.value ?? 0) <= LEAD_ALERT_DAILY_CAP;
}

export async function notifyNewLead(db: D1Database, lead: Lead, channels: LeadAlertChannels, now = Date.now()) {
	const settings = await readLeadAlert(db);
	if (!settings.push && !settings.whatsapp) return;
	if (!(await underCap(db, now))) return;
	const text = leadAlertText(lead);
	// One channel failing does not silence the other.
	const results = await Promise.allSettled([
		settings.push ? channels.push(text.title, text.body) : Promise.resolve(),
		settings.whatsapp && settings.phone ? channels.whatsapp(settings.phone, text.whatsapp) : Promise.resolve(),
	]);
	for (const result of results) if (result.status === "rejected") console.error("Lead alert failed", result.reason instanceof Error ? result.reason.message : result.reason);
}
