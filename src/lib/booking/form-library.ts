/** Calendar form definitions use the existing, backed-up JSON settings table on every DB dialect. */
import { and, eq, like } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingEvents, bookingRules } from "@/db/schema";
import { readValues, writeValue } from "./rules";
import { readCalendarForm } from "./form-library-utils";
import type { CalendarForm } from "./form-library-types";

type Db = ReturnType<typeof getDb>;
export const libraryKey = (id: string) => `library-form:${id}`;
export const formLinkKey = (eventId: string) => `library-link:${eventId}`;

export async function listCalendarForms(db: Db, userId: string): Promise<CalendarForm[]> {
	const rows = await db.select().from(bookingRules).where(and(eq(bookingRules.userId, userId), like(bookingRules.key, "library-form:%"))).orderBy(bookingRules.updatedAt);
	return rows.map(row => readCalendarForm(JSON.parse(row.value), row.key.slice("library-form:".length)));
}

export async function getCalendarForm(db: Db, userId: string, id: string): Promise<CalendarForm | null> {
	const [row] = await db.select().from(bookingRules).where(and(eq(bookingRules.key, libraryKey(id)), eq(bookingRules.userId, userId))).limit(1);
	return row ? readCalendarForm(JSON.parse(row.value), id) : null;
}

export async function eventCalendarForm(db: Db, eventId: string): Promise<CalendarForm | null> {
	const [event] = await db.select({ userId: bookingEvents.userId }).from(bookingEvents).where(eq(bookingEvents.id, eventId)).limit(1);
	if (!event) return null;
	const link = (await readValues(db, [formLinkKey(eventId)])).get(formLinkKey(eventId)) as { formId?: string } | undefined;
	return link?.formId ? getCalendarForm(db, event.userId, link.formId) : null;
}

export async function withCalendarFormLinks<T extends { id: string }>(db: Db, events: T[]) {
	const links = await readValues(db, events.map(event => formLinkKey(event.id)));
	return events.map(event => ({ ...event, calendarFormId: (links.get(formLinkKey(event.id)) as { formId?: string } | undefined)?.formId ?? "" }));
}

/** Validate before any booking type mutation. Missing property preserves legacy/custom forms. */
export async function prepareCalendarForm(db: Db, userId: string, input: unknown) {
	const body = { ...((input ?? {}) as Record<string, unknown>) };
	if (body.calendarFormId === undefined || body.calendarFormId === "") return body;
	if (typeof body.calendarFormId !== "string") throw new Error("Escolha um formulário válido.");
	const form = await getCalendarForm(db, userId, body.calendarFormId);
	if (!form) throw new Error("Formulário não encontrado nesta conta.");
	return { ...body, intake: form.intake, confirmationSubject: form.confirmationSubject, confirmationBody: form.confirmationBody, options: { ...((body.options ?? {}) as object), payment: form.payment, campaignId: (body.options as { campaignId?: unknown } | undefined)?.campaignId ?? form.campaignId }, marketingListId: body.marketingListId ?? form.listId, marketingTags: body.marketingTags ?? form.tags, marketingConsent: body.marketingConsent ?? form.consentText, marketingDoubleOptIn: body.marketingDoubleOptIn ?? form.doubleOptIn };
}

export async function saveCalendarFormLink(db: Db, eventId: string, userId: string, body: { calendarFormId?: unknown }) {
	if (typeof body.calendarFormId === "string") await writeValue(db, formLinkKey(eventId), userId, { formId: body.calendarFormId });
}

export async function validateFormCampaign(marketing: D1Database | undefined, input: Record<string, unknown>): Promise<string | null> {
	const id = (input.options as { campaignId?: unknown } | undefined)?.campaignId;
	if (!id) return null;
	if (!marketing || typeof id !== "string") return "Campanhas estão disponíveis apenas para o administrador principal.";
	const row = await marketing.prepare("SELECT list_id, status FROM marketing_flows WHERE id = ?").bind(id).first<{ list_id: string; status: string }>();
	return row?.status === "active" && row.list_id === input.marketingListId ? null : "Escolha uma campanha ativa da lista selecionada, ou somente confirmação.";
}

export async function linkedMeetingIds(db: Db, userId: string, formId: string): Promise<string[]> {
	const events = await db.select({ id: bookingEvents.id }).from(bookingEvents).where(eq(bookingEvents.userId, userId));
	const links = await withCalendarFormLinks(db, events);
	return links.filter(event => event.calendarFormId === formId).map(event => event.id);
}

export async function deleteCalendarForm(db: Db, userId: string, formId: string) {
	if ((await linkedMeetingIds(db, userId, formId)).length) throw new Error("Este formulário está vinculado a tipos de reunião. Troque o formulário dessas reuniões antes de excluir.");
	await db.delete(bookingRules).where(and(eq(bookingRules.key, libraryKey(formId)), eq(bookingRules.userId, userId)));
}

export { writeValue };
