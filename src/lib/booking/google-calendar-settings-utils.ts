import type { GoogleCalendar, GoogleCalendarSettings } from "./google-calendars-types";
import type { ExternalCalendar } from "./external-types";

export function googleReadingNeedsReview(connection: ExternalCalendar, settings: GoogleCalendarSettings): boolean {
	return !!connection.reviewRequired || (settings.revision ? settings.revision !== connection.settingsRevision : (settings.changedAt ?? 0) > connection.okAt);
}

/** Keep unavailable choices visible until the owner explicitly removes or replaces them. */
export function unavailableGoogleCalendarIds(settings: GoogleCalendarSettings, calendars: GoogleCalendar[]): string[] {
	const available = new Set(calendars.map(calendar => calendar.id));
	return [...new Set([...settings.hidden, ...settings.blocking, settings.destination])].filter(id => id && !available.has(id));
}

export function missingGoogleBookingCalendar(settings: GoogleCalendarSettings, calendars: GoogleCalendar[]): boolean {
	const available = new Set(calendars.map(calendar => calendar.id));
	return [...settings.blocking, settings.destination].some(id => !available.has(id));
}
