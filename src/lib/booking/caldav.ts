/** Read-only calendar-query REPORT (RFC 4791 §7.8). Credentials never follow redirects. */
import { parseDavXml, type DavElement } from "@/lib/dav/xml";
import { assertResolvesPublic, isPublicHttpsUrl } from "@/lib/security/public-url";
import { busyFromIcs, ExternalCalendarError, mergeIntervals, MAX_INTERVALS, type BusyResult } from "./external-utils";
import type { CaldavCredentials } from "./caldav-types";
import type { ExternalNet } from "./external-types";

const DAV = "DAV:";
const CALDAV = "urn:ietf:params:xml:ns:caldav";
const MAX_BYTES = 5 * 1024 * 1024;
const child = (element: DavElement, ns: string, name: string) => element.children.find((item) => item.ns === ns && item.name === name);
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export function readCaldavCredentials(input: { url?: unknown; username?: unknown; password?: unknown }): CaldavCredentials {
	const url = typeof input.url === "string" ? input.url.trim() : "";
	if (url.length > 2000 || !isPublicHttpsUrl(url) || new URL(url).port || new URL(url).hash) throw new ExternalCalendarError("bad_url");
	const username = typeof input.username === "string" ? input.username.trim() : "";
	const password = typeof input.password === "string" ? input.password : "";
	if (!username || username.length > 320 || /[:\r\n]/.test(username) || !password || password.length > 1000 || /[\r\n]/.test(password)) throw new ExternalCalendarError("permission");
	return { url, username, password };
}

/** No regular expressions over XML: require a full, successful DAV result before trusting free time. */
export function caldavBusy(xml: string, zone: string, from: number, to: number): BusyResult {
	try {
		const root = parseDavXml(xml);
		if (root.ns !== DAV || root.name !== "multistatus") throw new ExternalCalendarError("not_calendar");
		const busy: BusyResult = { busy: [], events: 0, unusual: 0 };
		for (const response of root.children) {
			if (response.ns !== DAV || response.name !== "response") throw new ExternalCalendarError("not_calendar");
			const status = child(response, DAV, "status");
			if (status && !/^HTTP\/\S+ 2\d\d\b/.test(status.text.trim())) throw new ExternalCalendarError("unreachable");
			let found = false;
			for (const propstat of response.children.filter((item) => item.ns === DAV && item.name === "propstat")) {
				const ok = /^HTTP\/\S+ 2\d\d\b/.test(child(propstat, DAV, "status")?.text.trim() ?? "");
				const prop = child(propstat, DAV, "prop");
				const data = prop && child(prop, CALDAV, "calendar-data");
				if (!data) continue;
				if (!ok || !data.text.trim().startsWith("BEGIN:VCALENDAR") || !data.text.trim().endsWith("END:VCALENDAR")) throw new ExternalCalendarError("not_calendar");
				found = true;
				const read = busyFromIcs(new TextEncoder().encode(data.text), zone, from, to);
				busy.busy.push(...read.busy);
				busy.events += read.events;
				busy.unusual += read.unusual;
				if (busy.busy.length > MAX_INTERVALS) throw new ExternalCalendarError("too_big");
			}
			if (!found) throw new ExternalCalendarError("not_calendar");
		}
		busy.busy = mergeIntervals(busy.busy);
		return busy;
	} catch (failure) {
		throw failure instanceof ExternalCalendarError ? failure : new ExternalCalendarError("not_calendar");
	}
}

export async function readCaldavBusy(input: CaldavCredentials, zone: string, from: number, to: number, net: ExternalNet = {}): Promise<BusyResult> {
	const credentials = readCaldavCredentials(input);
	try {
		await (net.resolve ?? assertResolvesPublic)(new URL(credentials.url).hostname);
		const auth = btoa(String.fromCharCode(...new TextEncoder().encode(`${credentials.username}:${credentials.password}`)));
		const response = await (net.fetch ?? fetch)(credentials.url, {
			method: "REPORT", redirect: "manual", signal: AbortSignal.timeout(10_000),
			headers: { Authorization: `Basic ${auth}`, Depth: "1", "Content-Type": "application/xml; charset=utf-8", Accept: "application/xml, text/xml" },
			body: `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${stamp(from)}" end="${stamp(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`,
		});
		if (response.status === 401 || response.status === 403) throw new ExternalCalendarError("permission");
		if (response.status !== 207) throw new ExternalCalendarError("unreachable");
		const reader = response.body?.getReader();
		if (!reader) throw new ExternalCalendarError("not_calendar");
		const decoder = new TextDecoder("utf-8", { fatal: true });
		let size = 0;
		let text = "";
		try {
			while (true) {
				const { value, done } = await reader.read();
				if (done) break;
				size += value.byteLength;
				if (size > MAX_BYTES) throw new ExternalCalendarError("too_big");
				text += decoder.decode(value, { stream: true });
			}
			text += decoder.decode();
		} finally { await reader.cancel().catch(() => undefined); }
		return caldavBusy(text, zone, from, to);
	} catch (failure) {
		// A network exception may contain the URL or the Authorization header.
		throw failure instanceof ExternalCalendarError ? failure : new ExternalCalendarError("unreachable");
	}
}
