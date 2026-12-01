import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { deliverSms, getSmsConfig, registerSender, saveSmsConfig } from "@/lib/booking/sms";
import type { StoredSmsConfig } from "@/lib/booking/sms-types";
import { readSmsConfig, smsProblem } from "@/lib/booking/sms-utils";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { readDialPhone } from "@/lib/forms/countries";

async function signedIn(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
	const denied = calendarAccessError(user);
	if (denied) return { error: denied } as const;
	if (request.method !== "GET" && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) } as const;
	return { env, user, error: null } as const;
}

/** The secret goes in and never comes out. */
const shown = ({ provider, from, accountSid, leadMinutes, dailyLimit, countries, secret }: StoredSmsConfig) => ({ provider, from, accountSid, leadMinutes, dailyLimit, countries, hasSecret: !!secret });

export async function GET(request: Request) {
	const access = await signedIn(request);
	return access.error ?? NextResponse.json({ sms: shown(await getSmsConfig(getDb(access.env), access.user.id)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const body = (await request.json().catch(() => null)) as { secret?: unknown } | null;
	const config = readSmsConfig(body);
	const secret = typeof body?.secret === "string" ? body.secret.trim().slice(0, 200) : "";
	if (!config) return NextResponse.json({ error: "Check the settings.", field: smsProblem(body) }, { status: 400 });
	const saved = await saveSmsConfig(access.env, access.user.id, config, secret, access.env.APP_URL?.trim() || new URL(request.url).origin);
	return saved === "secret" ? NextResponse.json({ error: "Enter the secret.", field: "secret" }, { status: 400 }) : NextResponse.json({ sms: shown(saved) });
}

/** `register` registers the saved sender name; otherwise a test message, billed like any other and counted in the daily limit. */
export async function POST(request: Request) {
	const access = await signedIn(request);
	if (access.error) return access.error;
	const body = (await request.json().catch(() => null)) as { to?: unknown; register?: unknown } | null;
	if (body?.register === true) {
		try {
			await registerSender(access.env, access.user.id);
		} catch (error) {
			return NextResponse.json({ error: error instanceof Error ? error.message : "SMS failed" }, { status: 422 });
		}
		return NextResponse.json({ registered: true });
	}
	const phone = readDialPhone(body?.to);
	if (!phone) return NextResponse.json({ error: "Enter a valid number." }, { status: 400 });
	try {
		await deliverSms(access.env, access.user.id, phone, "Teste de SMS do seu calendario.", `test-${access.user.id}-${Date.now()}`);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "SMS failed" }, { status: 422 });
	}
	return NextResponse.json({ sent: true });
}
