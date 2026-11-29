import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { getBookingRules } from "@/lib/booking/rules";
import { calendarText } from "@/lib/calendar/mail-text-utils";
import { getEnv } from "@/lib/cloudflare";
import { resolveLocale } from "@/lib/i18n/utils";
import { getBlocks, joinWaitlist } from "@/lib/booking/guards";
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

/** Puts the visitor on the type's waitlist; they get one e-mail when a place opens. */
export async function POST(request: Request, { params }: PublicBookingRouteContext) {
	const text = calendarText(pageLocale(request));
	if (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: text.tooManyAttempts }, { status: 429 });
	const state = await open(request, params, "waitlist");
	if (!state) return NextResponse.json({ error: text.eventNotFound }, { status: 404 });
	const input = await readEmail(request);
	if (!input || !input.name) return NextResponse.json({ error: text.missingDetails }, { status: 400 });
	if (isBlocked(await getBlocks(state.db, state.found.event.userId), input.email)) return NextResponse.json({ joined: true });
	if (await joinWaitlist(state.db, state.found.event, input.name, input.email) === "full") return NextResponse.json({ error: text.waitlistFull }, { status: 409 });
	return NextResponse.json({ joined: true });
}
