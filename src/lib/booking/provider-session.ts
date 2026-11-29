import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { isBookingProvider } from "./provider-oauth";
import type { ProviderRouteParams } from "./provider-types";
export type { ProviderRouteParams } from "./provider-types";

export async function providerSession(request: Request, route: ProviderRouteParams, mutation = false) {
	const { provider } = await route.params;
	if (!isBookingProvider(provider)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user, provider };
}
