import { NextResponse } from "next/server";
import { isConfirmationId, listConfirmationItems, readEntry, removeEntry, writeEntry } from "@/lib/marketing/confirmation";
import { isConfirmationKind, readConfirmationInput } from "@/lib/marketing/confirmation-utils";
import { readSetting, writeSetting } from "@/lib/marketing/engine";
import { requireMarketing } from "@/lib/marketing/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const sender = await readSetting<{ fromName?: string }>(access.db, "sender");
	return NextResponse.json({
		confirmation: readConfirmationInput(await readSetting(access.db, "confirmation")),
		sender: sender?.fromName ?? "",
		items: await listConfirmationItems(access.db),
	});
}

/** Without `kind` saves the general message; with it, approves that item's message. */
export async function PUT(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const input = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown } | null;
	const confirmation = readConfirmationInput(input);
	if (input?.kind === undefined) await writeSetting(access.db, "confirmation", confirmation);
	else if (isConfirmationKind(input.kind) && isConfirmationId(input.id)) await writeEntry(access.db, input.kind, input.id, { ...(await readEntry(access.db, input.kind, input.id)), draft: null, approved: confirmation });
	else return fail("Pedido inválido.", 400);
	return NextResponse.json({ confirmation });
}

/** Back to the general message. The entry stays, so the item keeps its name in the list. */
export async function DELETE(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const query = new URL(request.url).searchParams;
	const kind = query.get("kind");
	const id = query.get("id");
	if (!isConfirmationKind(kind) || !isConfirmationId(id)) return fail("Pedido inválido.", 400);
	if (kind === "booking") await writeEntry(access.db, kind, id, { ...(await readEntry(access.db, kind, id)), draft: null, approved: null });
	else await removeEntry(access.db, kind, id);
	return NextResponse.json({ ok: true });
}
