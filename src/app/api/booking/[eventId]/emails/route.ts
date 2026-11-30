import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { ConfirmationTemplatesUnavailableError, saveConfirmationTemplate } from "@/lib/booking/confirmation-templates";
import { parseConfirmationTemplateInput } from "@/lib/booking/confirmation-utils";
import { saveNotify } from "@/lib/booking/notify";
import { readNotify } from "@/lib/booking/notify-utils";

type Context = { params: Promise<{ eventId: string }> };

/** Save only the operational email settings; booking details and availability are not rewritten here. */
export async function PUT(request: Request, { params }: Context) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const denied = calendarAccessError(user);
	if (denied) return denied;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const { eventId } = await params;
	const db = getDb(env);
	const [event] = await db.select({ id: bookingEvents.id }).from(bookingEvents).where(and(eq(bookingEvents.id, eventId), eq(bookingEvents.userId, user.id))).limit(1);
	if (!event) return NextResponse.json({ error: "Booking type not found" }, { status: 404 });
	const body = await request.json().catch(() => null) as Record<string, unknown> | null;
	if (!body || !body.notify || typeof body.notify !== "object") return NextResponse.json({ error: "Email settings are missing" }, { status: 400 });
	const confirmation = parseConfirmationTemplateInput({ confirmationSubject: body.confirmationSubject, confirmationBody: body.confirmationBody });
	if (!confirmation) return NextResponse.json({ error: "Check the confirmation email's subject and message" }, { status: 400 });
	try {
		await saveConfirmationTemplate(db, event.id, confirmation);
		await saveNotify(db, event.id, user.id, readNotify(body.notify));
	} catch (error) {
		if (error instanceof ConfirmationTemplatesUnavailableError) return NextResponse.json({ error: error.message }, { status: 409 });
		throw error;
	}
	return NextResponse.json({ done: true });
}
