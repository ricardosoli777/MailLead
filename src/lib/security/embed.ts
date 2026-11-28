/**
 * Only the booking pages under /embed/ may be shown inside another site's iframe (R17). Every other response
 * keeps frame-ancestors 'self' and X-Frame-Options. This runs on the finished response because the header
 * rules of the framework cannot say "all paths but these".
 */
export const isEmbedPath = (pathname: string) => pathname.startsWith("/embed/");

// /embed/{username} and /embed/{username}/{slug}, nothing else. No encoded characters but the "+" a username
// may hold: an encoded slash or dot could be read as another page by whatever routes the request.
const EMBEDDABLE = /^\/embed\/(?=[^/]*[a-z0-9])(?:[a-z0-9._+-]|%2b)+(?:\/[a-z0-9-]+)?\/?$/i;

export function allowEmbedding(pathname: string, response: Response): Response {
	if (!EMBEDDABLE.test(pathname) || response.status !== 200 || !response.headers.get("Content-Type")?.startsWith("text/html")) return response;
	const headers = new Headers(response.headers);
	headers.delete("X-Frame-Options");
	const csp = headers.get("Content-Security-Policy");
	if (csp) headers.set("Content-Security-Policy", csp.replace("frame-ancestors 'self'", "frame-ancestors *"));
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
