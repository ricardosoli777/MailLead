import { NextResponse } from "next/server";
import { writeSetting } from "@/lib/marketing/engine";
import { LEAD_ALERT_KEY, leadAlertText, readLeadAlert, readLeadAlertInput } from "@/lib/marketing/lead-alert";
import { leadAlertChannels } from "@/lib/lead-alert-send";
import { requireMarketing } from "@/lib/marketing/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	return NextResponse.json({ settings: await readLeadAlert(access.db) });
}

export async function PUT(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const settings = readLeadAlertInput(await request.json().catch(() => null));
	if ("error" in settings) return fail(settings.error, 400);
	await writeSetting(access.db, LEAD_ALERT_KEY, settings);
	return NextResponse.json({ settings });
}

/** Sends an example through what is saved, so the owner sees it arrive. */
export async function POST(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const settings = await readLeadAlert(access.db);
	const channels = leadAlertChannels(access.env, access.db);
	const text = leadAlertText({ origin: "Teste do aviso", name: "Pessoa de exemplo", email: "exemplo@exemplo.com" });
	try {
		if (settings.push) await channels.push(text.title, text.body);
		if (settings.whatsapp && settings.phone) await channels.whatsapp(settings.phone, text.whatsapp);
	} catch (error) {
		return fail(error instanceof Error ? error.message : "O aviso não foi enviado.", 502);
	}
	return NextResponse.json({ ok: true });
}
