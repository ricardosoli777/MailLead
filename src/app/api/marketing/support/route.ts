import { NextResponse } from "next/server";
import { AiError, askSupport } from "@/lib/marketing/ai";
import { isAiProvider } from "@/lib/marketing/ai-utils";
import { requireMarketing } from "@/lib/marketing/server";
import { supportGuide } from "@/lib/support/search";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The Support balloon's AI answer. Only the question and the app's own help text go to the provider. */
export async function POST(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const input = (await request.json().catch(() => null)) as { provider?: unknown; key?: unknown; model?: unknown; question?: unknown } | null;
	const key = typeof input?.key === "string" ? input.key.trim().slice(0, 500) : "";
	const model = typeof input?.model === "string" ? input.model.trim().slice(0, 120) : "";
	const question = typeof input?.question === "string" ? input.question.trim().slice(0, 300) : "";
	if (!isAiProvider(input?.provider) || !key || !model) return fail("Configure o provedor, a chave e o modelo na aba IA.", 400);
	if (!question) return fail("Escreva a sua pergunta.", 400);
	try {
		return NextResponse.json({ answer: await askSupport({ provider: input.provider, key, model, question, guide: supportGuide({ isPrimaryAdmin: true }) }) });
	} catch (error) {
		if (error instanceof AiError) return fail(error.message, 502);
		throw error;
	}
}
