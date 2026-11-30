import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { authenticateApiKey, requireScope } from "@/lib/api/auth";

/** An API key with the scope, belonging to an account that still has the calendar. */
export async function authorizeBookingKey(env: CloudflareEnv, request: Request, scope: "bookings:read" | "bookings:write") {
	const auth = await authenticateApiKey(env, request.headers.get("authorization"));
	if (!auth || !requireScope(auth.scopes, scope)) return { userId: "", error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
	const [user] = await getDb(env).select({ disabled: users.disabled, calendarEnabled: users.calendarEnabled }).from(users).where(eq(users.id, auth.userId)).limit(1);
	if (!user || user.disabled) return { userId: "", error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
	if (!user.calendarEnabled) return { userId: "", error: NextResponse.json({ error: "Calendar is disabled for this account" }, { status: 403 }) } as const;
	return { userId: auth.userId, error: null } as const;
}
