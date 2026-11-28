import { NextResponse } from "next/server";
import { AiError, draftConfirmation } from "@/lib/marketing/ai";
import { isAiProvider } from "@/lib/marketing/ai-utils";
import { isConfirmationId, readEntry, writeEntry } from "@/lib/marketing/confirmation";
import { isConfirmationKind } from "@/lib/marketing/confirmation-utils";
import { requireMarketing } from "@/lib/marketing/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * Registers an item and, when the browser has an AI key, writes its draft. An item that already has a
 * message is left alone unless `again` is set. The key is used for this request only.
 */
export async function POST(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!input || !isConfirmationKind(input.kind) || !isConfirmationId(input.id)) return fail("Pedido inválido.", 400);
	const current = await readEntry(access.db, input.kind, input.id);
	const entry = { ...current, name: text(input.name, 120) || current.name, about: input.about === undefined ? current.about : text(input.about, 2000) };
	await writeEntry(access.db, input.kind, input.id, entry);
	const key = text(input.key, 500);
	const model = text(input.model, 120);
	if (!isAiProvider(input.provider) || !key || !model) return NextResponse.json({ draft: entry.draft, drafted: false });
	if (input.again !== true && (entry.draft || entry.approved)) return NextResponse.json({ draft: entry.draft, drafted: false });
	try {
		const draft = await draftConfirmation({ provider: input.provider, key, model, name: entry.name, about: entry.about });
		await writeEntry(access.db, input.kind, input.id, { ...entry, draft });
		return NextResponse.json({ draft, drafted: true });
	} catch (error) {
		if (error instanceof AiError) return fail(error.message, 502);
		throw error;
	}
}
