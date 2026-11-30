/** The two providers' send calls. Each installation brings its own account and pays it. */
import type { SmsConfig } from "./sms-types";

export async function sendSms(config: Pick<SmsConfig, "provider" | "from" | "accountSid">, secret: string, to: string, text: string, once: string): Promise<void> {
	let response: Response;
	if (config.provider === "twilio") {
		const sender: Record<string, string> = config.from.startsWith("MG") ? { MessagingServiceSid: config.from } : { From: config.from };
		response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`, {
			method: "POST",
			headers: { Authorization: `Basic ${btoa(`${config.accountSid}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ To: to, Body: text, ...sender }).toString(),
			signal: AbortSignal.timeout(15_000),
		});
	} else if (config.provider === "zernio") {
		response = await fetch("https://zernio.com/api/v1/sms/messages", {
			method: "POST",
			headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "Idempotency-Key": once },
			body: JSON.stringify({ from: config.from, to, text }),
			signal: AbortSignal.timeout(15_000),
		});
	} else throw new Error("SMS is off");
	if (!response.ok) throw await refusal(response);
}

/** The provider's own words, without any number. */
async function refusal(response: Response): Promise<Error> {
	const detail = (await response.json().catch(() => null)) as { message?: unknown; error?: unknown; code?: unknown } | null;
	const reason = String(detail?.message ?? detail?.error ?? "").replace(/\+?\d{7,}/g, "…").slice(0, 160);
	return new Error(`SMS refused (${response.status}${detail?.code ? `/${String(detail.code).slice(0, 20)}` : ""}) ${reason}`.trim());
}

/** Zernio only sends under a name that was registered in the account first. Registering costs nothing. */
export async function registerSenderName(secret: string, name: string): Promise<void> {
	const response = await fetch("https://zernio.com/api/v1/sms/sender-ids", {
		method: "POST",
		headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
		body: JSON.stringify({ senderId: name }),
		signal: AbortSignal.timeout(15_000),
	});
	if (!response.ok) throw await refusal(response);
}
