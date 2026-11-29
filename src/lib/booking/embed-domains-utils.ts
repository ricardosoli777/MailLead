/** The sites an owner lets show their booking page. None listed means any site. */
export const MAX_EMBED_DOMAINS = 20;

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

/** "https://www.Site.com/pagina", "*.site.com" and "site.com" all name a host; anything else is null. */
export function readDomain(text: string): string | null {
	const typed = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^\*\./, "");
	if (!typed) return null;
	try {
		// URL turns accented names into the form the browser compares against.
		const host = new URL(`https://${typed}`).hostname.replace(/^www\./, "").replace(/\.$/, "");
		return HOST.test(host) ? host : null;
	} catch {
		return null;
	}
}

/** Null when any line is not a site, or there are too many. */
export function readDomains(value: unknown): string[] | null {
	if (!Array.isArray(value)) return null;
	const lines = value.filter((line) => typeof line !== "string" || line.trim());
	const domains = lines.map((line) => (typeof line === "string" ? readDomain(line) : null));
	if (domains.some((domain) => !domain)) return null;
	const unique = [...new Set(domains as string[])];
	return unique.length > MAX_EMBED_DOMAINS ? null : unique;
}

/** Each site and its subdomains, over https. Our own pages stay allowed. */
export const frameAncestors = (domains: string[]) => (domains.length ? ["'self'", ...domains.flatMap((domain) => [`https://${domain}`, `https://*.${domain}`])].join(" ") : "*");
