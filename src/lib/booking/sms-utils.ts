/** Pure rules of the SMS reminder: settings, who may be messaged, and the text. */
import type { SmsConfig, SmsProvider } from "./sms-types";

export const SMS_LEADS = [60, 120, 360, 1440, 2880];
export const MAX_DAILY_SMS = 500;
export const SMS_LENGTH = 160;
export const DEFAULT_SMS_CONFIG: SmsConfig = { provider: "off", from: "", accountSid: "", leadMinutes: 120, dailyLimit: 20, countries: ["55"] };

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export type SmsProblem = "provider" | "from" | "accountSid" | "dailyLimit" | "countries" | "leadMinutes";

function parseSmsConfig(input: unknown): SmsConfig | SmsProblem {
	const body = (input ?? {}) as Record<string, unknown>;
	const provider = body.provider as SmsProvider;
	if (!["off", "twilio", "zernio"].includes(provider)) return "provider";
	const from = clean(body.from, 40);
	const accountSid = clean(body.accountSid, 40);
	const leadMinutes = Number(body.leadMinutes);
	const dailyLimit = Number(body.dailyLimit);
	const countries = (Array.isArray(body.countries) ? body.countries : []).map((code) => String(code).replace(/^\+/, "").trim()).filter(Boolean);
	// A number, a sender name of up to 11 characters, or a Twilio Messaging Service.
	if (provider !== "off" && !/^(?:\+\d{7,15}|MG[0-9a-fA-F]{32}|[A-Za-z0-9 ]{3,11})$/.test(from)) return "from";
	if (provider === "twilio" && !/^AC[0-9a-fA-F]{32}$/.test(accountSid)) return "accountSid";
	if (!SMS_LEADS.includes(leadMinutes)) return "leadMinutes";
	if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > MAX_DAILY_SMS) return "dailyLimit";
	if (!countries.length || countries.length > 20 || countries.some((code) => !/^[1-9]\d{0,3}$/.test(code))) return "countries";
	return { provider, from, accountSid: provider === "twilio" ? accountSid : "", leadMinutes, dailyLimit, countries: [...new Set(countries)] };
}

/** Null when something typed cannot work. The secret travels apart, because it is never read back. */
export function readSmsConfig(input: unknown): SmsConfig | null {
	const parsed = parseSmsConfig(input);
	return typeof parsed === "string" ? null : parsed;
}

/** Which field is wrong, so the screen can say it. */
export function smsProblem(input: unknown): SmsProblem | null {
	const parsed = parseSmsConfig(input);
	return typeof parsed === "string" ? parsed : null;
}

/** A name as sender: up to 11 characters with at least one letter, so a phone number never passes. */
export const isSenderName = (value: string) => /^(?=.*[A-Za-z])[A-Za-z0-9 ]{3,11}$/.test(value);

/** `digits` is a full number without "+". A public form could otherwise be used to bill costly destinations. */
export const countryAllowed = (digits: string, countries: string[]) => countries.some((code) => digits.startsWith(code));

/** Accented letters would switch the message to a 70-character alphabet and multiply its cost. */
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .,:;!?()'/+\-&@]/g, "").replace(/\s+/g, " ").trim();

/** One segment: the meeting's name is shortened so the time and the stop link always fit. */
export function smsReminderText(content: { locale: string; eventName: string; hostName: string; startsAt: Date; timeZone: string; stopUrl: string }): string {
	const portuguese = content.locale.toLowerCase().startsWith("pt");
	const when = new Intl.DateTimeFormat(portuguese ? "pt-BR" : "en-US", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: content.timeZone }).format(content.startsAt);
	const head = portuguese ? "Lembrete: " : "Reminder: ";
	const tail = `, ${plain(when)}. ${portuguese ? "Parar" : "Stop"}: ${content.stopUrl}`;
	const name = plain([content.eventName, content.hostName && `${portuguese ? "com" : "with"} ${content.hostName}`].filter(Boolean).join(" "));
	return `${head}${name.slice(0, Math.max(0, SMS_LENGTH - head.length - tail.length)).trim()}${tail}`;
}
