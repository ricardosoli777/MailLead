import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { getBookingRules } from "@/lib/booking/rules";
import { calendarText } from "@/lib/calendar/mail-text-utils";
import { getEnv } from "@/lib/cloudflare";
import { resolveLocale } from "@/lib/i18n/utils";
import { getBlocks, requestCode } from "@/lib/booking/guards";
import { isBlocked } from "@/lib/booking/guards-utils";
import { inviteUsable } from "@/lib/booking/invites";
import { loadPublicBookingEvent } from "../utils";
import type { PublicBookingRouteContext } from "../types";

const pageLocale = (request: Request) => resolveLocale(/(?:^|;\s*)mailflare-locale=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1]);

/** The type, open to this visitor, with the step this route serves switched on. */
async function open(request: Request, params: PublicBookingRouteContext["params"], rule: "verifyEmail" | "waitlist") {
	const url = new URL(request.url);
	const found = await loadPublicBookingEvent((await params).eventId, url.searchParams.get("username"));
	if (!found) return null;
	const db = getDb(getEnv());
	const rules = await getBookingRules(db, found.event.id);
	if (!rules[rule] || (rules.inviteOnly && !(await inviteUsable(db, found.event.id, url.searchParams.get("convite"))))) return null;
	return { found, db };
}

async function readEmail(request: Request) {
	const body = await request.json().catch(() => null) as { email?: unknown; name?: unknown } | null;
	const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
	const name = typeof body?.name === "string" ? body.name.trim() : "";
	return /^\S+@\S+\.\S+$/.test(email) && email.length <= 254 ? { email, name: name.slice(0, 120) } : null;
}

/** Sends the six-digit code a type with e-mail checking asks for. */
export async function POST(request: Request, { params }: PublicBookingRouteContext) {
	const text = calendarText(pageLocale(request));
	if (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: text.tooManyAttempts }, { status: 429 });
	const state = await open(request, params, "verifyEmail");
	if (!state) return NextResponse.json({ error: text.eventNotFound }, { status: 404 });
	const input = await readEmail(request);
	if (!input) return NextResponse.json({ error: text.missingDetails }, { status: 400 });
	// A blocked address hears the same as anyone, and gets no mail.
	if (isBlocked(await getBlocks(state.db, state.found.event.userId), input.email)) return NextResponse.json({ sent: true });
	try {
		if (!(await requestCode(getEnv(), state.found.event, input.email, pageLocale(request)))) return NextResponse.json({ error: text.codeWait }, { status: 429 });
	} catch (error) {
		console.error("Booking code was not sent", { eventId: state.found.event.id, error });
		return NextResponse.json({ error: text.codeFailed }, { status: 503 });
	}
	return NextResponse.json({ sent: true });
}
