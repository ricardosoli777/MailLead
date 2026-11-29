import { providerApi } from "./provider-oauth";
import { ExternalCalendarError, mergeIntervals, MAX_INTERVALS, type BusyInterval } from "./external-utils";
import type { ExternalNet } from "./external-types";

type GraphTime = { dateTime?: string; timeZone?: string };
type GraphEvent = { start?: GraphTime; end?: GraphTime; showAs?: string; isCancelled?: boolean };
// Prefer UTC is sent on every request, including pagination. Reject unexpected time zones.
const time = (value?: GraphTime) => {
	if (!value?.dateTime || (value.timeZone && !["UTC", "Etc/UTC"].includes(value.timeZone))) throw new ExternalCalendarError("unreachable");
	const instant = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(value.dateTime) ? value.dateTime : `${value.dateTime}Z`);
	if (!Number.isFinite(instant)) throw new ExternalCalendarError("unreachable");
	return instant / 1000;
};

/** calendarView supports both personal and work accounts, unlike getSchedule. */
export async function readMicrosoftBusy(env: CloudflareEnv, userId: string, from: number, to: number, net: ExternalNet = {}): Promise<BusyInterval[]> {
	let path = `/me/calendarView?${new URLSearchParams({ startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), "$select": "start,end,showAs,isCancelled", "$top": "1000" })}`;
	const busy: BusyInterval[] = [];
	const seen = new Set<string>();
	for (let page = 0; page < 30; page++) {
		if (seen.has(path)) throw new ExternalCalendarError("unreachable");
		seen.add(path);
		const response = await providerApi(env, "microsoft", userId, path, { method: "GET" }, net);
		const data = await response.json().catch(() => null) as { value?: GraphEvent[]; "@odata.nextLink"?: string } | null;
		if (!response.ok || !Array.isArray(data?.value)) throw new ExternalCalendarError("unreachable");
		for (const event of data.value) {
			if (event.isCancelled || event.showAs === "free") continue;
			const start = Math.floor(time(event.start));
			const end = Math.ceil(time(event.end));
			if (end <= start) throw new ExternalCalendarError("unreachable");
			busy.push([start, end]);
		}
		const next = data["@odata.nextLink"];
		if (!next) {
			const merged = mergeIntervals(busy);
			if (merged.length > MAX_INTERVALS) throw new ExternalCalendarError("too_big");
			return merged;
		}
		const url = new URL(next);
		if (url.origin !== "https://graph.microsoft.com" || url.username || url.password || url.pathname !== "/v1.0/me/calendarView") throw new ExternalCalendarError("unreachable");
		path = url.pathname.slice("/v1.0".length) + url.search;
	}
	throw new ExternalCalendarError("too_big");
}
