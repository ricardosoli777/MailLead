/** Blocked senders and one-time codes: pure helpers. */

export const MAX_BLOCKS = 500;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const CODE_COOLDOWN_SECONDS = 60;
export const CODES_PER_EMAIL_DAY = 5;
export const MAX_WAITLIST = 100;

const digits = (value: string) => value.replace(/\D/g, "");

/** One entry per line: an e-mail, a domain (with or without @) or a phone. Anything else is dropped. */
export function readBlocks(input: unknown): string[] {
	const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[\n,;]+/) : [];
	const clean = list.flatMap((entry) => {
		if (typeof entry !== "string") return [];
		const value = entry.trim().toLowerCase();
		if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return [value];
		if (/^@?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value)) return [`@${value.replace(/^@/, "")}`];
		const phone = digits(value);
		return phone.length >= 8 && phone.length <= 15 && /^[+\d\s().-]+$/.test(value) ? [`+${phone}`] : [];
	});
	return [...new Set(clean)].slice(0, MAX_BLOCKS);
}

/** A domain blocks its subdomains too; a phone matches whatever way it was typed. */
export function isBlocked(blocks: string[], email: string, phone = ""): boolean {
	const address = email.trim().toLowerCase();
	const host = address.slice(address.lastIndexOf("@") + 1);
	const number = digits(phone);
	return blocks.some((entry) => {
		if (entry.startsWith("@")) return host === entry.slice(1) || host.endsWith(`.${entry.slice(1)}`);
		if (entry.startsWith("+")) return !!number && (number === entry.slice(1) || number.endsWith(entry.slice(1)) || entry.slice(1).endsWith(number) && number.length >= 8);
		return entry === address;
	});
}

export type StoredCode = { hash: string; expires: number; tries: number; sentAt: number; day: string; sent: number };

export function newCode(): string {
	const [value] = crypto.getRandomValues(new Uint32Array(1));
	return String(value % 1_000_000).padStart(6, "0");
}

/** Whether another code may go to this address now. */
export function mayResend(stored: StoredCode | null, now: number): boolean {
	if (!stored) return true;
	if (now - stored.sentAt < CODE_COOLDOWN_SECONDS * 1000) return false;
	return stored.day !== new Date(now).toISOString().slice(0, 10) || stored.sent < CODES_PER_EMAIL_DAY;
}
