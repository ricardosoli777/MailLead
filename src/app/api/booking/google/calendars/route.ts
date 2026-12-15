import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { readJsonObject } from "@/lib/http/request";
import { normalizeTimeZone } from "@/lib/time/utils";
import { googleCalendarSettings } from "@/lib/booking/google-calendar-settings";
import { createGoogleCalendar, listGoogleCalendars, saveGoogleCalendarSettings } from "@/lib/booking/google-calendars";
import { ExternalCalendarError } from "@/lib/booking/external-utils";
import { googleCalendarReviewRequired, requireGoogleCalendarReview } from "@/lib/booking/external";
import { missingGoogleBookingCalendar } from "@/lib/booking/google-calendar-settings-utils";

async function session(request: Request, mutation = false) {
	const env = getEnv(), user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, {status:401}) };
	const denied = calendarAccessError(user); if (denied) return {error:denied};
	if (mutation && !hasValidSessionMutationOrigin(request)) return {error:NextResponse.json({error:"Invalid origin"},{status:403})};
	return {env,user};
}
const failure = (error: unknown, reviewRequired?: boolean) => NextResponse.json({error:error instanceof ExternalCalendarError ? error.code : "unreachable", ...(reviewRequired === undefined ? {} : {reviewRequired})},{status:400});
export async function GET(request: Request) {
	const {env,user,error}=await session(request); if(error)return error;
	try {
		const calendars = await listGoogleCalendars(env, user.id);
		const settings = await googleCalendarSettings(env, user.id);
		let reviewRequired = await googleCalendarReviewRequired(env, user.id);
		// Discovery has already proved a selected calendar unavailable; do not wait for the cron to pause bookings.
		if (!reviewRequired && missingGoogleBookingCalendar(settings, calendars)) {
			await requireGoogleCalendarReview(env, user.id);
			reviewRequired = true;
		}
		return NextResponse.json({ calendars, settings, reviewRequired }, { headers: { "Cache-Control": "private, no-store" } });
	} catch(error){return failure(error, await googleCalendarReviewRequired(env, user.id).catch(() => true));}
}
export async function PUT(request: Request) {
	const {env,user,error}=await session(request,true);if(error)return error;
	try {return await saveGoogleCalendarSettings(env,user.id,await readJsonObject(request)) ? NextResponse.json({done:true}) : NextResponse.json({error:"invalid"},{status:400});}catch(error){return failure(error);}
}
export async function POST(request: Request) {
	const {env,user,error}=await session(request,true);if(error)return error;
	const input=await readJsonObject<{name?:unknown;requestId?:unknown;zone?:unknown}>(request);
	try {const calendar=await createGoogleCalendar(env,user.id,input?.name,input?.requestId,normalizeTimeZone(typeof input?.zone==="string"?input.zone:"UTC"));return NextResponse.json({calendar});}catch(error){return failure(error);}
}
