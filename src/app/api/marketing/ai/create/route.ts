import { NextResponse } from "next/server";
import { templateWriter } from "@/lib/marketing/ai-templates";
import { funnelGraph, readFunnel } from "@/lib/marketing/ai-utils";
import { createFlow } from "@/lib/marketing/flows";
import { requireMarketing } from "@/lib/marketing/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Turns an approved proposal into templates and a draft funnel. Nothing is activated or sent. */
export async function POST(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const input = (await request.json().catch(() => null)) as { funnel?: unknown; listId?: unknown } | null;
	const funnel = readFunnel(input?.funnel);
	if (!funnel) return fail("A proposta está vazia.", 400);

	const now = Date.now();
	const templates = await templateWriter(access.db, funnel.name, now);
	const graph = funnelGraph(funnel, templates.add);
	const problem = await templates.save();
	if (problem) return fail(problem, 400);
	const listId = typeof input?.listId === "string" ? input.listId.slice(0, 80) : "";
	const id = await createFlow(access.db, { name: funnel.name, listId, triggerTag: funnel.triggerTag, goalTag: funnel.goalTag, graph }, now);
	return NextResponse.json({ id }, { status: 201 });
}
