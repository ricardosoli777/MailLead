import { prepareCalendarForm, saveCalendarFormLink, withCalendarFormLinks, validateFormCampaign } from "@/lib/booking/form-library";
import { and, eq } from "drizzle-orm";
import { isUniqueConstraintError } from "@/lib/database-errors";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { parseBookingEventInput } from "@/lib/booking/utils";
import { getEnv } from "@/lib/cloudflare";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import type { BookingEventRouteContext } from "./types";
import { validBookingHostIds } from "@/lib/booking/hosts";
import { ConfirmationTemplatesUnavailableError, saveConfirmationTemplate, withConfirmationTemplates } from "@/lib/booking/confirmation-templates";
import { parseConfirmationTemplateInput } from "@/lib/booking/confirmation-utils";
import { parseBookingMarketingInput, saveBookingMarketing, withBookingMarketing } from "@/lib/booking/marketing";
import { listMailingLists } from "@/lib/marketing/contacts";
import { removeEntry } from "@/lib/marketing/confirmation";
import { removeBookingRules, saveBookingRules, withBookingRules } from "@/lib/booking/rules";
import { readRules } from "@/lib/booking/rules-utils";
import { saveIntake, withIntake } from "@/lib/booking/intake";
import { saveNotify, withNotify } from "@/lib/booking/notify";
import { saveOptions, withOptions } from "@/lib/booking/options";
import { readOptions } from "@/lib/booking/options-utils";
import { readNotify } from "@/lib/booking/notify-utils";
import { saveHours, withHours } from "@/lib/booking/hours";
import { readDates } from "@/lib/booking/hours-utils";
import { readIntake } from "@/lib/booking/intake-utils";
import { paymentOptionsError } from "@/lib/booking/payments/validate";

export async function PATCH(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	let body: Record<string, unknown>;
	try { body = await prepareCalendarForm(getDb(env), user.id, await request.json()); }
	catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid form" }, { status: 400 }); }
	const campaignError = await validateFormCampaign(user.isPrimaryAdmin ? env.MARKETING_DB : undefined, body);
	if (campaignError) return NextResponse.json({ error: campaignError }, { status: 400 });
	const paymentError = await paymentOptionsError(env, user, body);
	if (paymentError) return NextResponse.json({ error: paymentError }, { status: 400 });
	const input = parseBookingEventInput(body);
	const sentDates = (body as { dates?: unknown } | null)?.dates;
	if (sentDates !== undefined && !readDates(sentDates)) return NextResponse.json({ error: "Check the specific dates." }, { status: 400 });
	if (!input) return NextResponse.json({ error: "Enter valid booking details and availability." }, { status: 400 });
	const confirmation = parseConfirmationTemplateInput(body);
	if (confirmation === null) return NextResponse.json({ error: "Check the confirmation email's subject and message." }, { status: 400 });
	const { eventId } = await params;
	const db = getDb(env);
	const canManageHosts = user.role === "admin";
	const hostIds = await validBookingHostIds(db, user.id, input.hostIds, canManageHosts);
	if (!hostIds) return NextResponse.json({ error: "Choose users from the host list." }, { status: 400 });
	const [taken] = await db.select({ id: bookingEvents.id }).from(bookingEvents).where(and(eq(bookingEvents.userId, user.id), eq(bookingEvents.slug, input.slug))).limit(1);
	if (taken && taken.id !== eventId) return NextResponse.json({ error: "This event link is already in use." }, { status: 409 });
	try {
		const [event] = await db.update(bookingEvents).set({ ...input, hostIds: JSON.stringify(hostIds), weekdays: JSON.stringify(input.weekdays), timeRanges: JSON.stringify(input.timeRanges), updatedAt: new Date() }).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).returning();
		if (!event) return NextResponse.json({ error: "Booking event not found" }, { status: 404 });
		if (confirmation) await saveConfirmationTemplate(db, event.id, confirmation);
		const rules = (body as { rules?: unknown } | null)?.rules;
		if (rules !== undefined) await saveBookingRules(db, event.id, user.id, readRules(rules));
		const intake = (body as { intake?: unknown } | null)?.intake;
		if (intake !== undefined) await saveIntake(db, event.id, user.id, readIntake(intake));
		const notify = (body as { notify?: unknown } | null)?.notify;
		if (notify !== undefined) await saveNotify(db, event.id, user.id, readNotify(notify));
		const options = (body as { options?: unknown } | null)?.options;
		if (options !== undefined) await saveOptions(db, event.id, user.id, readOptions(options));
		await saveCalendarFormLink(db, event.id, user.id, body);
		await saveHours(db, event.id, user.id, (body ?? {}) as { dates?: unknown; scheduleId?: unknown; weekdays?: unknown; timeRanges?: unknown });
		let [saved] = await withOptions(db, await withNotify(db, await withHours(db, await withIntake(db, await withBookingRules(db, await withConfirmationTemplates(db, [event]))))));
		const marketing = user.isPrimaryAdmin ? env.MARKETING_DB : undefined;
		if (marketing) {
			const settings = parseBookingMarketingInput(body);
			if (settings) await saveBookingMarketing(marketing, event.id, settings);
			[saved] = await withBookingMarketing(marketing, [saved]);
		}
		return NextResponse.json({ event: (await withCalendarFormLinks(db, [saved]))[0], marketingLists: marketing ? await listMailingLists(marketing) : null });
	} catch (error) {
		if (isUniqueConstraintError(error)) return NextResponse.json({ error: "This event link is already in use." }, { status: 409 });
		if (error instanceof ConfirmationTemplatesUnavailableError) return NextResponse.json({ error: error.message }, { status: 409 });
		throw error;
	}
}

export async function DELETE(request: Request, { params }: BookingEventRouteContext) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const { eventId } = await params;
	const [event] = await getDb(env).delete(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).returning();
	if (event && user.isPrimaryAdmin && env.MARKETING_DB) await removeEntry(env.MARKETING_DB, "booking", event.id);
	if (event) await removeBookingRules(getDb(env), event.id);
	return event ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Booking event not found" }, { status: 404 });
}
