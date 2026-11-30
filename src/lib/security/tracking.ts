/**
 * Google Analytics and the Meta Pixel may load only on the public booking pages. Every other response keeps
 * the application's policy, including the manage page, whose address is a secret.
 */
const BOOKING_PAGE = /^\/(?:c\/[^/]+|book\/(?!manage(?:\/|$))[^/]+)(?:\/[^/]+)?\/?$/;

const ADDITIONS: Record<string, string> = {
	"script-src": "https://www.googletagmanager.com https://connect.facebook.net",
	"connect-src": "https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.facebook.com https://connect.facebook.net",
};

export function allowTracking(pathname: string, response: Response): Response {
	if (!BOOKING_PAGE.test(pathname) || !response.headers.get("Content-Type")?.startsWith("text/html")) return response;
	const csp = response.headers.get("Content-Security-Policy");
	if (!csp) return response;
	const headers = new Headers(response.headers);
	headers.set("Content-Security-Policy", csp.split("; ").map((directive) => {
		const extra = ADDITIONS[directive.split(" ")[0]];
		return extra ? `${directive} ${extra}` : directive;
	}).join("; "));
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
