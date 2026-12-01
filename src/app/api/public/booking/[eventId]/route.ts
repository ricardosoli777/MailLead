import { after, NextResponse } from "next/server";
import { availableBookingSlots } from "@/lib/booking/availability";
import { getEnv } from "@/lib/cloudflare";
import { clientAtLimit, createBookedCalendarEvents } from "@/lib/booking/create";
import { sendBookingConfirmation } from "@/lib/booking/confirmation";
import { recordBooking } from "@/lib/booking/bookings";
import { syncNewBooking } from "@/lib/booking/sync";
import { markBookingEvent } from "@/lib/booking/events";
import { manageUrl, sendBookingChange } from "@/lib/booking/notices";
import { checkCode, getBlocks, consumeCode } from "@/lib/booking/guards";
import { getOptions } from "@/lib/booking/options";
import { durationChoices, locationChoices } from "@/lib/booking/options-utils";
import { isBlocked } from "@/lib/booking/guards-utils";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { turnstileSiteKey, verifyTurnstileToken } from "@/lib/auth/turnstile";
import { readBookingMarketing, recordBookingContact } from "@/lib/booking/marketing";
import { calendarText } from "@/lib/calendar/mail-text-utils";
import { checkMailDomain } from "@/lib/marketing/domain-check";
import { alertNewLead } from "@/lib/lead-alert-send";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings, calendarEvents, bookingPayments } from "@/db/schema";
import { startBookingPayment, expireBookingPayments } from "@/lib/booking/payments/service";
import { stripeConfig } from "@/lib/booking/payments/stripe";
import { getIntake } from "@/lib/booking/intake";
import { claimInvite, inviteUsable, releaseInvite } from "@/lib/booking/invites";
import { getBookingRules } from "@/lib/booking/rules";
import { publicTracking } from "@/lib/booking/tracking";
import { assignedHost } from "@/lib/booking/teams";
import { getSmsConfig, recordSmsConsent, smsActive } from "@/lib/booking/sms";
import { countryAllowed } from "@/lib/booking/sms-utils";
import { readDialPhone } from "@/lib/forms/countries";
import { answerLines, fieldType, fullNameField, isFullName, readAnswers } from "@/lib/forms/fields";
import { sendConfirmationMail } from "@/lib/marketing/run";
import { resolveLocale } from "@/lib/i18n/utils";
import type { PublicBookingRouteContext, PublicBookingSubmission } from "./types";
import { loadPublicBookingEvent, parseBookingGuestEmails } from "./utils";

/** The language the booking page is shown in: the visitor's choice, else the app default. */
const pageLocale = (request: Request) => resolveLocale(/(?:^|;\s*)mailflare-locale=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1]);

/** What the form says above the button; null when booking adds nobody to marketing. */
async function marketingNotice(found: { feedsMarketing: boolean; event: { id: string } }, locale: string) {
	const db = getEnv().MARKETING_DB;
	if (!db || !found.feedsMarketing) return null;
	const settings = await readBookingMarketing(db, found.event.id);
	return settings.consentText || calendarText(locale)[settings.doubleOptIn ? "marketingConfirmNotice" : "marketingNotice"];
}

/** The type's questions. The WhatsApp box only where a marketing list can record the permission. */
async function publicIntake(found: { feedsMarketing: boolean; event: { id: string } }) {
	const intake = await getIntake(getDb(getEnv()), found.event.id);
	const records = !!getEnv().MARKETING_DB && found.feedsMarketing;
	return { ...intake, whatsapp: { ...intake.whatsapp, enabled: intake.whatsapp.enabled && records } };
}

/** The widget needs the public key and the check needs the secret: with only one, neither is used. */
const botCheckKey = () => (getEnv().TURNSTILE_SECRET_KEY ? turnstileSiteKey(getEnv()) : undefined);

export async function GET(request: Request, { params }: PublicBookingRouteContext) {
	const { eventId } = await params;
	const found = await loadPublicBookingEvent(eventId, new URL(request.url).searchParams.get("username"));
	if (!found) return NextResponse.json({ error: calendarText(pageLocale(request)).eventNotFound }, { status: 404 });
	// A type closed to the public answers nothing without a link that is still good.
	if ((await getBookingRules(getDb(getEnv()), found.event.id)).inviteOnly && !(await inviteUsable(getDb(getEnv()), found.event.id, new URL(request.url).searchParams.get("convite")))) {
		return NextResponse.json({ error: calendarText(pageLocale(request)).eventNotFound }, { status: 404 });
	}
	const choices = await getOptions(getDb(getEnv()), found.event.id);
	const durations = durationChoices(found.event.durationMinutes, choices);
	const asked = Number(new URL(request.url).searchParams.get("duracao"));
	const durationMinutes = durations.includes(asked) ? asked : found.event.durationMinutes;
	await expireBookingPayments(getEnv());
	const booked: { startsAt: string; endsAt: string; localDate: string; time: string }[] = [];
	const payable = (slot: { startsAt: string }) => !choices.payment || Date.parse(slot.startsAt) > Date.now() + 32 * 60_000;
	const slots = (await availableBookingSlots(getEnv(), { ...found.event, durationMinutes }, undefined, [], false, booked)).filter(payable);
	const rules = await getBookingRules(getDb(getEnv()), found.event.id);
	return NextResponse.json({ options: { sms: smsActive(await getSmsConfig(getDb(getEnv()), found.event.userId)), verifyEmail: !!rules.verifyEmail, waitlist: !!rules.waitlist, approval: !!rules.requireApproval, durations, durationMinutes, locations: locationChoices(found.event.location, choices), guests: choices.guests, ...(choices.payment ? { payment: choices.payment } : {}) }, event: found.event, intake: await publicIntake(found), hostName: found.hostName, slots, booked: booked.filter(payable), notice: await marketingNotice(found, pageLocale(request)), turnstileSiteKey: botCheckKey() ?? null, tracking: await publicTracking(getDb(getEnv()), found.event.userId, request) });
}

export async function POST(request: Request, { params }: PublicBookingRouteContext) {
	const locale = pageLocale(request);
	const text = calendarText(locale);
	if (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: text.tooManyAttempts }, { status: 429 });
	const { eventId } = await params;
	const found = await loadPublicBookingEvent(eventId, new URL(request.url).searchParams.get("username"));
	if (!found) return NextResponse.json({ error: text.eventNotFound }, { status: 404 });
	const db = getDb(getEnv());
	const invite = new URL(request.url).searchParams.get("convite");
	const rules = await getBookingRules(db, found.event.id);
	const inviteOnly = !!rules.inviteOnly;
	if (inviteOnly && !(await inviteUsable(db, found.event.id, invite))) return NextResponse.json({ error: text.eventNotFound }, { status: 404 });
	const body = await request.json().catch(() => null) as PublicBookingSubmission | null;
	const name = typeof body?.name === "string" ? body.name.trim() : "";
	const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
	if (!name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || typeof body?.startsAt !== "string") return NextResponse.json({ error: text.missingDetails }, { status: 400 });
	const choices = await getOptions(db, found.event.id);
	const price = choices.payment;
	if (price) {
		try {
			if (!await stripeConfig(getEnv())) return NextResponse.json({ error: text.paymentUnavailable }, { status: 503 });
			await db.select({ id: bookingPayments.bookingId }).from(bookingPayments).limit(1);
		} catch { return NextResponse.json({ error: text.paymentUnavailable }, { status: 503 }); }
		await expireBookingPayments(getEnv());
	}
	const chosen = body as { durationMinutes?: unknown; location?: unknown } | null;
	const duration = chosen?.durationMinutes === undefined ? found.event.durationMinutes : Number(chosen.durationMinutes);
	const places = locationChoices(found.event.location, choices);
	const place = typeof chosen?.location === "string" && chosen.location ? chosen.location : found.event.location;
	if (!durationChoices(found.event.durationMinutes, choices).includes(duration) || (place !== found.event.location && !places.includes(place))) return NextResponse.json({ error: text.invalidDetails }, { status: 400 });
	// From here on the type is the one the guest picked.
	found.event = { ...found.event, durationMinutes: duration, location: place };
	const guestEmails = choices.guests ? parseBookingGuestEmails(body?.guestEmails, email) : [];
	const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
	if (!guestEmails || notes.length > 2000 || (body?.notes !== undefined && typeof body.notes !== "string")) return NextResponse.json({ error: text.invalidDetails }, { status: 400 });
	const intake = await publicIntake(found);
	if (fullNameField(intake.fields) && !isFullName(name)) return NextResponse.json({ error: text.fullName }, { status: 400 });
	const answers = readAnswers(intake.fields, body.answers);
	if (!answers.ok) return NextResponse.json({ error: (answers.problem === "missing" ? text.fieldMissing : text.fieldInvalid).replace("{field}", () => answers.field) }, { status: 400 });
	const typedWhatsApp = intake.whatsapp.enabled && typeof body.whatsapp === "string" ? body.whatsapp.trim() : "";
	const whatsapp = typedWhatsApp ? readDialPhone(typedWhatsApp) : null;
	const allowsWhatsApp = intake.whatsapp.enabled && body.whatsappConsent === true;
	if ((typedWhatsApp || allowsWhatsApp) && !whatsapp) return NextResponse.json({ error: text.whatsappInvalid }, { status: 400 });
	const answered = [...answerLines(intake.fields, answers.values), ...(whatsapp ? [`WhatsApp: +${whatsapp}${allowsWhatsApp ? " (autorizou mensagens)" : ""}`] : [])].join("\n").slice(0, 7000);
	const phone = whatsapp ? `+${whatsapp}` : answers.values[intake.fields.find((field) => fieldType(field) === "phone")?.key ?? ""];
	// The same answer as a taken time would tell a blocked person too much; this one sends them to the owner.
	if (isBlocked(await getBlocks(db, found.event.userId), email, phone ?? "")) return NextResponse.json({ error: text.blocked }, { status: 403 });
	if (botCheckKey() && !(await verifyTurnstileToken(getEnv(), request, body.turnstileToken, "booking"))) return NextResponse.json({ error: text.robotCheck }, { status: 403 });
	if (rules.verifyEmail && !(await checkCode(db, found.event.id, email, (body as { emailCode?: unknown }).emailCode))) return NextResponse.json({ error: text.codeInvalid, needsCode: true }, { status: 400 });
	if (await clientAtLimit(getEnv(), found.event, email)) return NextResponse.json({ error: text.clientLimit }, { status: 409 });
	const slots = await availableBookingSlots(getEnv(), found.event);
	const slot = slots.find((item) => item.startsAt === body.startsAt);
	if (!slot) return NextResponse.json({ error: text.slotTaken }, { status: 409 });
	if (price && Date.parse(slot.startsAt) <= Date.now() + 32 * 60_000) return NextResponse.json({ error: text.slotTaken }, { status: 409 });
	// Asked for on the form: checked before booking, so a wrong number is told instead of silently dropped.
	let smsPhone: string | null = null;
	if (body.smsPhone) {
		const config = await getSmsConfig(db, found.event.userId);
		smsPhone = smsActive(config) ? readDialPhone(body.smsPhone) : null;
		if (smsActive(config) && (!smsPhone || !countryAllowed(smsPhone, config.countries))) return NextResponse.json({ error: text.smsNumber }, { status: 400 });
	}
	// Claimed before booking, so the same link cannot book twice at once; given back if nothing was booked.
	if (inviteOnly && !(await claimInvite(db, found.event.id, invite!))) return NextResponse.json({ error: text.eventNotFound }, { status: 404 });
	let booked = false;
	const calendarIds: string[] = [];
	try {
		booked = await createBookedCalendarEvents(getEnv(), found.event, name, email, slot.startsAt, slot.endsAt, guestEmails, [answered, notes].filter(Boolean).join("\n\n"), calendarIds);
	} finally {
		if (!booked && inviteOnly) await releaseInvite(db, found.event.id, invite!);
	}
	if (!booked) return NextResponse.json({ error: text.slotTaken }, { status: 409 });
	if (rules.verifyEmail) await consumeCode(db, found.event.id, email);
	const pending = !!rules.requireApproval;
	const record = await recordBooking(getEnv(), { event: found.event, guestName: name, guestEmail: email, guestEmails, phone: phone ?? "", details: [answered, notes].filter(Boolean).join("\n\n"), startsAt: slot.startsAt, endsAt: slot.endsAt, calendarIds, locale, pending, awaitingPayment: !!price });
	if (price && !record) {
		if (calendarIds.length) await db.delete(calendarEvents).where(inArray(calendarEvents.id, calendarIds));
		if (inviteOnly) await releaseInvite(db, found.event.id, invite!);
		return NextResponse.json({ error: text.slotTaken }, { status: 503 });
	}
	if (record && smsPhone) await recordSmsConsent(db, found.event.userId, record.id, smsPhone);
	if (record) found.hostName = (await assignedHost(db, record.id))?.name ?? found.hostName;
	// Before the confirmation, so it carries the Meet link.
	const meet = record && !pending && !price ? await syncNewBooking(getEnv(), record.id) : null;
	if (meet) found.event = { ...found.event, location: meet };
	const manageLink = record ? manageUrl(getEnv(), new URL(request.url).origin, record.token) : undefined;
	// A request waiting for approval gets its confirmation, and its link, only once approved.
	const [stored] = pending && record ? await db.select().from(bookings).where(eq(bookings.id, record.id)).limit(1) : [];
	if (!price) {
		if (stored) await sendBookingChange(getEnv(), stored, { kind: "pending", by: "guest", publicOrigin: new URL(request.url).origin });
		else await sendBookingConfirmation(getEnv(), { uid: record?.id, manageLink, event: found.event, hostName: found.hostName, guestName: name, guestEmail: email, notes, startsAt: slot.startsAt, endsAt: slot.endsAt, locale, publicOrigin: new URL(request.url).origin });
	}
	let confirmMarketing = false;
	try {
		const notice = await marketingNotice(found, locale);
		const db = getEnv().MARKETING_DB;
		// An address whose domain takes no mail is not worth keeping.
		if (notice && db && !(await checkMailDomain(email.slice(email.lastIndexOf("@") + 1)))) {
			confirmMarketing = (await recordBookingContact(db, {
				eventId: found.event.id,
				eventName: found.event.name,
				name,
				email,
				noticeText: notice,
				fields: answers.values,
				whatsapp: whatsapp && allowsWhatsApp ? { phone: whatsapp, text: intake.whatsapp.text } : undefined,
				awaitingPayment: !!price,
				deferredCampaignId: choices.campaignId,
				sendConfirmation: (to, token, listId) => sendConfirmationMail(getEnv(), db, to, `agendamento ${found.event.name}`, token, [["booking", found.event.id], ["list", listId]]),
			})).confirm;
		}
	} catch (error) {
		// The meeting is booked: a marketing failure must not tell the person otherwise.
		console.error("Booking contact was not recorded", error);
	}
	if (!price) await markBookingEvent(getEnv(), { userId: found.event.userId, guestEmail: email, id: record?.id }, "created");
	const marketingDb = getEnv().MARKETING_DB;
	if (marketingDb) {
		const env = getEnv();
		const when = new Date(slot.startsAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: found.event.timeZone });
		// Sent after the answer, so the visitor never waits for the owner's phone.
		after(() => alertNewLead(env, marketingDb, { origin: `Agendamento: ${found.event.name}`, name, email, phone, when }));
	}
	if (price && record) {
		try {
			const origin = (getEnv().APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");
			const checkoutUrl = await startBookingPayment(getEnv(), record.id, record.token, price, origin, pending);
			return NextResponse.json({ awaitingPayment: true, checkoutUrl, confirmMarketing });
		} catch { return NextResponse.json({ error: text.paymentFailed }, { status: 503 }); }
	}
	return NextResponse.json({ booked: true, pending, confirmMarketing, thankYouUrl: pending ? "" : choices.thankYouUrl || "", startsAt: slot.startsAt, endsAt: slot.endsAt });
}
