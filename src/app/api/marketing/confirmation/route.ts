import { NextResponse } from "next/server";
import { readConfirmationInput } from "@/lib/marketing/confirmation-utils";
import { readSetting, writeSetting } from "@/lib/marketing/engine";
import { requireMarketing } from "@/lib/marketing/server";

export async function GET(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const sender = await readSetting<{ fromName?: string }>(access.db, "sender");
	return NextResponse.json({ confirmation: readConfirmationInput(await readSetting(access.db, "confirmation")), sender: sender?.fromName ?? "" });
}

export async function PUT(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const confirmation = readConfirmationInput(await request.json().catch(() => null));
	await writeSetting(access.db, "confirmation", confirmation);
	return NextResponse.json({ confirmation });
}
