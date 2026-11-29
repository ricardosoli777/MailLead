import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { removeStripeConfig, saveStripeConfig, stripeConfig, stripeRequest, PaymentError } from "@/lib/booking/payments/stripe";

async function session(request: Request, mutation = false) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (!user.isPrimaryAdmin) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user };
}

export async function GET(request: Request) {
	const { env, error } = await session(request);
	if (error) return error;
	try {
		const config = await stripeConfig(env);
		return NextResponse.json({ configured: !!config, live: config?.live ?? false, webhookUrl: `${(env.APP_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "")}/api/public/payments/stripe` });
	} catch { return NextResponse.json({ error: "unreadable_key" }, { status: 400 }); }
}

export async function PUT(request: Request) {
	const { env, user, error } = await session(request, true);
	if (error) return error;
	const body = await request.json().catch(() => null) as { secretKey?: unknown; webhookSecret?: unknown } | null;
	try { return await saveStripeConfig(env, user.id, body?.secretKey, body?.webhookSecret) ? NextResponse.json({ done: true }) : NextResponse.json({ error: "bad_key" }, { status: 400 }); }
	catch (failure) { return NextResponse.json({ error: failure instanceof PaymentError ? failure.message : "unreachable" }, { status: 400 }); }
}

export async function POST(request: Request) {
	const { env, error } = await session(request, true);
	if (error) return error;
	try {
		const config = await stripeConfig(env);
		if (!config) return NextResponse.json({ error: "not_configured" }, { status: 400 });
		const response = await stripeRequest(config, "/balance", "GET");
		return response.ok ? NextResponse.json({ done: true }) : NextResponse.json({ error: "permission" }, { status: 400 });
	} catch { return NextResponse.json({ error: "unreachable" }, { status: 400 }); }
}

export async function DELETE(request: Request) {
	const { env, error } = await session(request, true);
	if (error) return error;
	await removeStripeConfig(env);
	return NextResponse.json({ done: true });
}
