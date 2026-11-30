import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { calendarAccessError } from "@/lib/calendar/api-auth";
import { getEnv } from "@/lib/cloudflare";
import { newId } from "@/lib/ids";
import { deleteCalendarForm, getCalendarForm, libraryKey, linkedMeetingIds, listCalendarForms, writeValue } from "@/lib/booking/form-library";
import { readCalendarForm } from "@/lib/booking/form-library-utils";
import { paymentOptionsError } from "@/lib/booking/payments/validate";
import { listMailingLists } from "@/lib/marketing/contacts";
import { listFlows } from "@/lib/marketing/flows";

async function access(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	const denied = calendarAccessError(user);
	if (denied) return { error: denied };
	if (request.method !== "GET" && !hasValidSessionMutationOrigin(request)) return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user, db: getDb(env) };
}

export async function GET(request: Request) {
	const ctx = await access(request); if (ctx.error) return ctx.error;
	const { db, user, env } = ctx;
	const forms = await listCalendarForms(db, user.id);
	const marketing = user.isPrimaryAdmin ? env.MARKETING_DB : undefined;
	return NextResponse.json({ forms: await Promise.all(forms.map(async form => ({ ...form, meetingIds: await linkedMeetingIds(db, user.id, form.id) }))), lists: marketing ? await listMailingLists(marketing) : [], campaigns: marketing ? await listFlows(marketing) : [], canMarket: !!marketing, canCharge: user.isPrimaryAdmin });
}

export async function POST(request: Request) { return save(request, false); }
export async function PUT(request: Request) { return save(request, true); }
async function save(request: Request, updating: boolean) {
	const ctx = await access(request); if (ctx.error) return ctx.error;
	const { db, user, env } = ctx;
	const input = await request.json().catch(() => null) as Record<string, unknown> | null;
	try {
		if (!input) throw new Error("Informe os dados do formulário.");
		const id = updating && typeof input.id === "string" ? input.id : newId("cform");
		if (updating && !await getCalendarForm(db, user.id, id)) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
		const form = readCalendarForm(input, id);
		const paymentError = await paymentOptionsError(env, user, { options: { payment: form.payment } });
		if (paymentError) throw new Error(paymentError);
		const marketing = user.isPrimaryAdmin ? env.MARKETING_DB : undefined;
		if (!marketing && (form.listId || form.campaignId || form.tags || form.doubleOptIn)) throw new Error("Marketing está disponível apenas para o administrador principal.");
		if (marketing && form.listId && !await marketing.prepare("SELECT id FROM marketing_lists WHERE id = ?").bind(form.listId).first()) throw new Error("Escolha uma lista existente.");
		if (form.campaignId && marketing) {
			const campaign = await marketing.prepare("SELECT list_id, status FROM marketing_flows WHERE id = ?").bind(form.campaignId).first<{ list_id: string; status: string }>();
			if (!campaign || campaign.status !== "active" || campaign.list_id !== form.listId) throw new Error("Escolha uma campanha ativa da lista selecionada.");
		}
		await writeValue(db, libraryKey(id), user.id, form);
		return NextResponse.json({ form }, { status: updating ? 200 : 201 });
	} catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível salvar." }, { status: 400 }); }
}

export async function DELETE(request: Request) {
	const ctx = await access(request); if (ctx.error) return ctx.error;
	const id = new URL(request.url).searchParams.get("id") ?? "";
	if (!await getCalendarForm(ctx.db, ctx.user.id, id)) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
	try { await deleteCalendarForm(ctx.db, ctx.user.id, id); return NextResponse.json({ ok: true }); }
	catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível excluir." }, { status: 409 }); }
}
