import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents } from "@/db/schema";
import { newId } from "@/lib/ids";
import { escapeLike, LIKE_ESCAPE } from "@/db/sql";
import { dateFromZonedFields, zonedDateFields } from "@/lib/time/utils";
import { BOOKED_PREFIX } from "./home-utils";
import { getBookingRules } from "./rules";
import { getOptions } from "./options";
import { availableBookingSlots } from "./availability";
import { byLoad, isRotating } from "./teams";
import { periodBounds } from "./rules-utils";
import type { BookingEventRecord } from "./types";

const COLUMNS = [
	"id", "user_id", "mailbox_id", "title", "description", "location", "attendees", "color", "repeat", "repeat_days",
	"excluded_occurrences", "time_zone", "starts_at", "ends_at", "created_at", "updated_at",
];

/** This type's bookings on the first host's calendar: one row per booking. */
const bookingsOf = (event: BookingEventRecord) => sql`from ${calendarEvents} taken where taken.${sql.identifier("user_id")} = ${event.hostIds[0]}
	and taken.${sql.identifier("description")} like ${`${BOOKED_PREFIX}%`}
	and taken.${sql.identifier("title")} like ${`${escapeLike(event.name)} com %`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}`;

/** The person who booked is the first attendee. */
const upcomingOf = (event: BookingEventRecord, email: string, nowSeconds: number) => sql`${bookingsOf(event)} and taken.${sql.identifier("starts_at")} > ${nowSeconds}
	and taken.${sql.identifier("attendees")} like ${`${escapeLike(JSON.stringify([email]).slice(0, -1))}%`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}`;

/** Whether this e-mail already holds as many meetings of the type as the owner allows. */
export async function clientAtLimit(env: CloudflareEnv, event: BookingEventRecord, email: string): Promise<boolean> {
	const { clientLimit } = await getBookingRules(getDb(env), event.id);
	if (!clientLimit) return false;
	// Rotating, the client's meetings are spread over the hosts; together, the first host holds them all.
	const holders = (await isRotating(getDb(env), event)) ? event.hostIds : event.hostIds.slice(0, 1);
	let total = 0;
	for (const hostId of holders) {
		const rows = await getDb(env).all<{ total: number | string }>(sql`select count(*) as total ${upcomingOf({ ...event, hostIds: [hostId] }, email, Math.floor(Date.now() / 1000))}`);
		total += Number(rows[0]?.total ?? 0);
	}
	return total >= clientLimit;
}

/**
 * Inserts one calendar event per host, but only when none of the hosts is busy, in a single statement so two
 * guests cannot take the same slot. Unanswered invitations (response_status needs-action) do not block, matching
 * availableBookingSlots, so every offered slot can be booked. Returns whether every host was booked.
 */
export async function createBookedCalendarEvents(env: CloudflareEnv, event: BookingEventRecord, guestName: string, guestEmail: string, startsAt: string, endsAt: string, guestEmails: string[] = [], notes = "", createdIds: string[] = []): Promise<boolean> {
	const hostIds = event.hostIds;
	if (!hostIds.length) return false;
	if (await isRotating(getDb(env), event)) {
		if (await clientAtLimit(env, event, guestEmail)) return false;
		// Each host is tried alone, least busy first; the single-statement insert below still decides.
		for (const hostId of await byLoad(getDb(env), event, hostIds)) {
			const alone = { ...event, hostIds: [hostId] };
			const free = (await availableBookingSlots(env, alone, undefined, [], true)).some((slot) => Date.parse(slot.startsAt) === Date.parse(startsAt));
			if (free && await createBookedCalendarEvents(env, alone, guestName, guestEmail, startsAt, endsAt, guestEmails, notes, createdIds)) return true;
		}
		return false;
	}
	const startSeconds = Math.floor(new Date(startsAt).getTime() / 1000);
	const endSeconds = Math.floor(new Date(endsAt).getTime() / 1000);
	const nowSeconds = Math.floor(Date.now() / 1000);
	// The rest time is checked in the same statement, so two guests cannot squeeze into it together.
	const rules = await getBookingRules(getDb(env), event.id);
	const busyUntil = endSeconds + rules.bufferAfter * 60;
	const busyFrom = startSeconds - rules.bufferBefore * 60;
	const ids = hostIds.map(() => newId("evt"));
	const requested = sql.join(hostIds.map((id, index) => sql`select ${id} as host_id, ${ids[index]} as event_id`), sql` union all `);
	const hostList = sql.join(hostIds.map((id) => sql`${id}`), sql`, `);
	const columns = sql.join(COLUMNS.map((name) => sql.identifier(name)), sql`, `);
	// Limits are counted by the same statement that books, so two guests cannot both take the last place.
	const localDate = zonedDateFields(new Date(startsAt), event.timeZone).toISOString().slice(0, 10);
	const conditions = ([["day", rules.dailyLimit], ["week", rules.weeklyLimit], ["month", rules.monthlyLimit]] as const)
		.filter(([, limit]) => limit > 0)
		.map(([period, limit]) => {
			const [from, to] = periodBounds(localDate, period).map((date) => Math.floor(dateFromZonedFields(new Date(`${date}T00:00:00Z`), event.timeZone).getTime() / 1000));
			return sql` and (select count(*) ${bookingsOf(event)} and taken.${sql.identifier("starts_at")} >= ${from} and taken.${sql.identifier("starts_at")} < ${to}) < ${limit}`;
		});
	if (rules.clientLimit) conditions.push(sql` and (select count(*) ${upcomingOf(event, guestEmail, nowSeconds)}) < ${rules.clientLimit}`);
	const { seats } = await getOptions(getDb(env), event.id);
	const sameTime = (alias: string) => sql`${sql.raw(alias)}.${sql.identifier("description")} like ${`${BOOKED_PREFIX}%`}
		and ${sql.raw(alias)}.${sql.identifier("title")} like ${`${escapeLike(event.name)} com %`} escape ${sql.raw(`'${LIKE_ESCAPE}'`)}
		and ${sql.raw(alias)}.${sql.identifier("starts_at")} = ${startSeconds} and ${sql.raw(alias)}.${sql.identifier("ends_at")} = ${endSeconds}`;
	// A group time: the people already in it do not block, until the seats run out.
	if (seats > 1) conditions.push(sql` and (select count(*) from ${calendarEvents} seat where seat.${sql.identifier("user_id")} = ${hostIds[0]} and ${sameTime("seat")}) < ${seats}`);
	const notSameGroup = seats > 1 ? sql` and not (${sameTime("busy")})` : sql``;
	const underLimit = sql.join(conditions, sql``);
	const description = [`Agendado por ${guestName} (${guestEmail})`, notes].filter(Boolean).join("\n\n");
	await getDb(env).run(sql`insert into ${calendarEvents} (${columns})
		select requested_hosts.event_id, requested_hosts.host_id, null, ${`${event.name} com ${guestName}`}, ${description}, ${event.location},
			${JSON.stringify([guestEmail, ...guestEmails])}, ${event.color}, 'none', '[]', '[]', ${event.timeZone}, ${startSeconds}, ${endSeconds}, ${nowSeconds}, ${nowSeconds}
		from (${requested}) requested_hosts
		where (select count(*) from ${calendarEvents} busy where busy.${sql.identifier("user_id")} in (${hostList}) and busy.${sql.identifier("repeat")} = 'none'
			and (busy.${sql.identifier("response_status")} is null or busy.${sql.identifier("response_status")} <> 'needs-action')
			and busy.${sql.identifier("starts_at")} < ${busyUntil} and busy.${sql.identifier("ends_at")} > ${busyFrom}${notSameGroup}) = 0${underLimit}`);
	// D1's change counter can include DAV trigger writes. Check our new, unpredictable IDs,
	// not metadata that differs between database runtimes, before reporting a taken slot.
	const inserted = await getDb(env).select({ id: calendarEvents.id }).from(calendarEvents).where(inArray(calendarEvents.id, ids));
	const booked = inserted.length === hostIds.length;
	if (booked) createdIds.push(...ids);
	return booked;
}
