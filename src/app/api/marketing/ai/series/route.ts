import { NextResponse } from "next/server";
import { templateWriter } from "@/lib/marketing/ai-templates";
import { readFunnel, seriesFromFunnel } from "@/lib/marketing/ai-utils";
import { requireMarketing } from "@/lib/marketing/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Saves the e-mails of a proposal as templates. Scheduling goes through the campaign routes and their review. */
export async function POST(request: Request) {
	const access = await requireMarketing(request);
	if (access.error) return access.error;
	const input = (await request.json().catch(() => null)) as { funnel?: unknown } | null;
	const funnel = readFunnel(input?.funnel);
	const series = funnel ? seriesFromFunnel(funnel) : [];
	if (!funnel || !series.length) return fail("A proposta não tem e-mails.", 400);
	const templates = await templateWriter(access.db, funnel.name, Date.now());
	const emails = series.map(({ email }) => ({ templateId: templates.add(email), name: `${funnel.name} · ${email.name}`.slice(0, 120), subject: email.subject }));
	const problem = await templates.save();
	if (problem) return fail(problem, 400);
	return NextResponse.json({ emails }, { status: 201 });
}
