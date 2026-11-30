/** Private, read-only calendar overlays. Never copies remote events into calendar_events. */
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings } from "@/db/schema";
import { dateFromZonedFields } from "@/lib/time/utils";
import { googleApi, googleEventId } from "./google";
import { googleRefreshToken, listExternalCalendars } from "./external";
import { ExternalCalendarError } from "./external-utils";
import { listGoogleCalendars } from "./google-calendars";
import { googleCalendarSettings } from "./google-calendar-settings";
import type { ExternalNet } from "./external-types";
import type { ExternalDisplayCalendar, ExternalDisplayEvent } from "./external-display-types";

type GoogleTime = { dateTime?: string; date?: string };
type GoogleItem = { id?: string; summary?: string; location?: string; htmlLink?: string; status?: string; transparency?: string; start?: GoogleTime; end?: GoogleTime };
export function googleDisplayTime(value: GoogleTime | undefined, zone: string): string | null {
	if (value?.dateTime && /(?:Z|[+-]\d\d:\d\d)$/i.test(value.dateTime)) {
		const date = new Date(value.dateTime);
		return Number.isFinite(date.getTime()) ? date.toISOString() : null;
	}
	if (value?.date && /^\d{4}-\d\d-\d\d$/.test(value.date)) {
		const date = dateFromZonedFields(new Date(`${value.date}T00:00:00Z`), zone);
		return Number.isFinite(date.getTime()) ? date.toISOString() : null;
	}
	return null;
}
export function googleDisplayEvent(item: GoogleItem, sourceId: string, sourceName: string, zone: string): ExternalDisplayEvent | null {
	if (!item.id || typeof item.id !== "string" || item.status === "cancelled") return null;
	const startsAt = googleDisplayTime(item.start, zone), endsAt = googleDisplayTime(item.end, zone);
	if (!startsAt || !endsAt || endsAt <= startsAt) return null;
	let sourceUrl: string | undefined;
	try { const url = new URL(item.htmlLink ?? ""); if (url.protocol === "https:" && (url.hostname === "calendar.google.com" || (url.hostname === "www.google.com" && url.pathname === "/calendar/event")) && !url.username && !url.password) sourceUrl = url.href; } catch { /* no link */ }
	return { id: `external:${sourceId}:${item.id}`, title: typeof item.summary === "string" ? item.summary.slice(0, 500) : "", location: typeof item.location === "string" ? item.location.slice(0, 1000) : "", startsAt, endsAt, sourceId, sourceName, sourceUrl, allDay: !!item.start?.date, blocksTime: item.transparency !== "transparent" };
}

export async function readGoogleDisplay(env: CloudflareEnv, token: string, sourceId: string, sourceName: string, zone: string, from: Date, to: Date, excluded: Set<string> = new Set(), net: ExternalNet = {}, calendarId = "primary"): Promise<ExternalDisplayEvent[]> {
	const params = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "1000", timeZone: zone, fields: "timeZone,nextPageToken,items(id,summary,location,htmlLink,status,transparency,start,end)" });
	const events: ExternalDisplayEvent[] = [], seen = new Set<string>();
	for (let page = 0; page < 5; page++) {
		const response = await googleApi(env, token, `/calendars/${encodeURIComponent(calendarId)}/events?${params}`, { method: "GET" }, net);
		const data = await response.json().catch(() => null) as { items?: GoogleItem[]; nextPageToken?: string } | null;
		if (!response.ok || !Array.isArray(data?.items)) throw new ExternalCalendarError("unreachable");
		for (const item of data.items) {
			if (excluded.has(item.id ?? "")) continue;
			const event = googleDisplayEvent(item, sourceId, sourceName, zone);
			if (event && !seen.has(event.id)) { seen.add(event.id); events.push(event); }
		}
		if (!data.nextPageToken) return events;
		if (typeof data.nextPageToken !== "string" || data.nextPageToken.length > 4096 || seen.has(`page:${data.nextPageToken}`)) break;
		seen.add(`page:${data.nextPageToken}`); params.set("pageToken", data.nextPageToken);
	}
	throw new ExternalCalendarError("too_big");
}

export async function externalCalendarDisplay(env: CloudflareEnv, userId: string, from: Date, to: Date, net: ExternalNet = {}) {
	const sources = await listExternalCalendars(env, userId);
	const events: ExternalDisplayEvent[] = [], calendars: ExternalDisplayCalendar[] = [];
	for (const source of sources) {
		const calendar = { id: source.id, name: source.name, kind: source.kind ?? "ics", error: false, limited: source.kind !== "google" };
		if (source.kind !== "google") calendars.push(calendar);
		try {
			if (source.kind === "google") {
				const token = await googleRefreshToken(env, userId);
				if (!token) throw new ExternalCalendarError("reconnect");
				// MailLead reservations already appear locally. Exclude their deterministic Google copies.
				const own = await getDb(env).select({ id: bookings.id }).from(bookings).where(and(eq(bookings.userId, userId), lt(bookings.startsAt, to), gt(bookings.endsAt, from)));
				const excluded = new Set(await Promise.all(own.map(item => googleEventId(item.id))));
				const settings = await googleCalendarSettings(env,userId);
				let owned;
				try { owned=await listGoogleCalendars(env,userId,net); } catch(error) {
					if(settings.hidden.includes("primary"))continue;
					const fallback={...calendar,reconnect:error instanceof ExternalCalendarError && error.code==="permission"};
					calendars.push(fallback);
					try{events.push(...await readGoogleDisplay(env,token,source.id,source.name,source.zone,from,to,excluded,net));}catch{fallback.error=true;}
					continue;
				}
				let reads=0;
				for(const item of owned){
					if(settings.hidden.includes(item.id))continue;
					const id=`google:${encodeURIComponent(item.id)}`;
					const entry: ExternalDisplayCalendar={id,name:item.name,kind:"google",error:false,limited:false,hidden:settings.hidden.includes(item.id),color:item.color};
					calendars.push(entry);
					if(reads++>=25){entry.error=true;continue;}
					try { events.push(...(await readGoogleDisplay(env,token,id,item.name,item.zone,from,to,excluded,net,item.id)).map(event=>({...event,color:item.color}))); }catch{entry.error=true;}
				}
			} else {
				// Other connections currently retain only busy intervals, not remote titles.
				const { getExternalDisplayBusy } = await import("./external");
				const busy = await getExternalDisplayBusy(env, userId, source.id);
				for (const [start, end] of busy) if (start < to.getTime() / 1000 && end > from.getTime() / 1000) events.push({ id: `external:${source.id}:${start}:${end}`, title: "", location: "", startsAt: new Date(start * 1000).toISOString(), endsAt: new Date(end * 1000).toISOString(), sourceId: source.id, sourceName: source.name });
				calendar.error = !!source.error;
			}
		} catch { calendar.error = true; if (source.kind === "google" && !calendars.some(item=>item.kind==="google")) calendars.push(calendar); }
	}
	return { calendars, events };
}
