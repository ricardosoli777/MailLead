import { googleApi } from "./google";
import { ExternalCalendarError } from "./external-utils";
import type { ExternalNet } from "./external-types";
import type { GoogleCalendar } from "./google-calendars-types";

/** Token-based discovery also validates a renewed connection before bookings reopen. */
export async function listGoogleCalendarsWithToken(env: CloudflareEnv, token: string, net: ExternalNet = {}): Promise<GoogleCalendar[]> {
	const params = new URLSearchParams({ maxResults: "250", minAccessRole: "owner", showHidden: "true", fields: "nextPageToken,items(id,summary,summaryOverride,backgroundColor,primary,timeZone,accessRole,deleted)" });
	const calendars: GoogleCalendar[] = [], seen = new Set<string>();
	for (let page = 0; page < 4; page++) {
		const response = await googleApi(env, token, `/users/me/calendarList?${params}`, { method: "GET" }, net);
		if (response.status === 403) throw new ExternalCalendarError("permission");
		const data = await response.json().catch(() => null) as { items?: Array<{id?: string; summary?: string; summaryOverride?: string; primary?: boolean; timeZone?: string; backgroundColor?: string; accessRole?: string; deleted?: boolean}>; nextPageToken?: string } | null;
		if (!response.ok || !Array.isArray(data?.items)) throw new ExternalCalendarError("unreachable");
		for (const item of data.items) {
			if (!item.id || typeof item.id !== "string" || item.accessRole !== "owner" || item.deleted || seen.has(item.id)) continue;
			seen.add(item.id);
			calendars.push({ id: item.primary ? "primary" : item.id, name: String(item.summaryOverride || item.summary || "Google Agenda").slice(0, 200), primary: !!item.primary, color: /^#[a-f0-9]{6}$/i.test(item.backgroundColor ?? "") ? item.backgroundColor! : "#7c3aed", zone: item.timeZone || "UTC" });
		}
		if (!data.nextPageToken) return calendars;
		if (typeof data.nextPageToken !== "string" || data.nextPageToken.length > 4096 || seen.has(`page:${data.nextPageToken}`)) break;
		seen.add(`page:${data.nextPageToken}`); params.set("pageToken", data.nextPageToken);
	}
	throw new ExternalCalendarError("too_big");
}
