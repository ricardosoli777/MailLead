import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { allowBookingAttempt } from "@/lib/auth/rate-limit";
import { stopLinkExists, stopSms } from "@/lib/booking/sms";
import { getEnv } from "@/lib/cloudflare";
import type { SmsRouteContext } from "./types";

const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const answer = (found: boolean) => NextResponse.json(found ? { ok: true } : { error: "Link not found" }, { status: found ? 200 : 404, headers: noStore });

/** Only says whether the link is real: link scanners open links, so opening one must stop nothing. */
export async function GET(_request: Request, { params }: SmsRouteContext) {
	return answer(await stopLinkExists(getDb(getEnv()), (await params).token));
}

export async function POST(request: Request, { params }: SmsRouteContext) {
	if (!(await allowBookingAttempt(getEnv(), request))) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
	return answer(await stopSms(getDb(getEnv()), (await params).token));
}
