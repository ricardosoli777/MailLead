import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingEvents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { ensureBookingUsername } from "@/lib/booking/username";
import { landingEditorData, LandingConflictError, publishLandingDraft, saveLandingDraft, unpublishLandingPage } from "@/lib/booking/landing";
import { withBookingRules } from "@/lib/booking/rules";

async function access(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (request.method !== "GET" && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user, db: getDb(env) };
}
async function meetings(db: ReturnType<typeof getDb>, userId: string) {
	const events = await db.select({ id: bookingEvents.id, slug: bookingEvents.slug, name: bookingEvents.name, description: bookingEvents.description, durationMinutes: bookingEvents.durationMinutes, location: bookingEvents.location, color: bookingEvents.color }).from(bookingEvents).where(and(eq(bookingEvents.userId, userId), eq(bookingEvents.enabled, true))).orderBy(bookingEvents.createdAt);
	return (await withBookingRules(db, events)).filter(event => !event.rules.inviteOnly).map(event => ({ ...event, rules: undefined }));
}
export async function GET(request: Request) {
	const ctx = await access(request); if (ctx.error) return ctx.error;
	const username = await ensureBookingUsername(ctx.env, ctx.user.id, ctx.user.email);
	return NextResponse.json({ ...await landingEditorData(ctx.db, ctx.user, username), events: await meetings(ctx.db, ctx.user.id) }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
	const ctx = await access(request); if (ctx.error) return ctx.error;
	const body = await request.json().catch(() => null) as { action?: string; page?: unknown; revision?: unknown; publishedRevision?: unknown } | null;
	try {
		if (!body) throw new Error("Informe os dados da página.");
		if (body.action === "save") {
			const saved = await saveLandingDraft(ctx.db, ctx.user.id, body.page, body.revision);
			return NextResponse.json({ revision: saved.revision, draft: saved.page });
		}
		const data = await landingEditorData(ctx.db, ctx.user, "");
		if (body.action === "publish") {
			if (!data.revision || body.revision !== data.revision) throw new LandingConflictError();
			const ids = new Set((await meetings(ctx.db, ctx.user.id)).map(event => event.id));
			if (data.draft.meetingIds?.some(id => !ids.has(id))) throw new Error("A seleção contém uma reunião desativada, privada ou removida. Atualize os tipos selecionados.");
			const published = await publishLandingDraft(ctx.db, ctx.user.id, body.revision);
			return NextResponse.json({ publishedRevision: published.revision, publishedAt: published.savedAt });
		}
		if (body.action === "unpublish") {
			if (body.publishedRevision !== data.publishedRevision) throw new LandingConflictError();
			await unpublishLandingPage(ctx.db, ctx.user.id);
			return NextResponse.json({ publishedRevision: null, publishedAt: null });
		}
		throw new Error("Ação inválida.");
	} catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível salvar." }, { status: error instanceof LandingConflictError ? 409 : 400 }); }
}
