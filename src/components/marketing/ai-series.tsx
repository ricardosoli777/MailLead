"use client";

// Dates and list for a series the AI wrote. Each e-mail becomes a scheduled campaign, after the usual review.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AiFunnel } from "@/lib/marketing/ai-types";
import { seriesFromFunnel } from "@/lib/marketing/ai-utils";
import type { CampaignReview } from "@/lib/marketing/campaigns-types";
import { marketingRequest } from "./marketing-request";

type Saved = { templateId: string; name: string; subject: string };

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const pad = (value: number) => String(value).padStart(2, "0");
const local = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Tomorrow at 9, plus the days the AI left between the e-mails. */
function suggested(day: number) {
	const date = new Date();
	date.setDate(date.getDate() + 1 + day);
	date.setHours(9, 0, 0, 0);
	return local(date);
}

export function AiSeries({ funnel, onScheduled }: { funnel: AiFunnel; onScheduled: (count: number) => void }) {
	const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
	const [listId, setListId] = useState("");
	const [dates, setDates] = useState(() => seriesFromFunnel(funnel).map(({ day }) => suggested(day)));
	/** Templates are saved once per proposal; scheduled ones leave this list so a retry never repeats them. */
	const [saved, setSaved] = useState<Saved[] | null>(null);
	const [done, setDone] = useState(0);
	const [review, setReview] = useState<CampaignReview | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const series = seriesFromFunnel(funnel);

	useEffect(() => {
		marketingRequest<{ lists: { id: string; name: string }[] }>("/api/marketing/lists")
			.then((data) => { setLists(data.lists); setListId(data.lists.length === 1 ? data.lists[0].id : ""); })
			.catch((loadError: Error) => setError(loadError.message));
	}, []);

	const campaign = (email: Saved, index: number) => ({ name: email.name, templateId: email.templateId, subject: email.subject, listId, tag: "", includeInactive: false, scheduledAt: new Date(dates[index]).getTime() });
	const early = () => dates.slice(done).some((date) => !(new Date(date).getTime() > Date.now() + 5 * 60_000));

	async function run(action: () => Promise<void>) {
		setBusy(true);
		setError("");
		try {
			await action();
		} catch (actionError) {
			setError((actionError as Error).message);
		} finally {
			setBusy(false);
		}
	}

	const check = () => run(async () => {
		if (!listId) throw new Error("Escolha a lista.");
		if (early()) throw new Error("Todas as datas precisam estar no futuro.");
		const emails = saved ?? (await marketingRequest<{ emails: Saved[] }>("/api/marketing/ai/series", json({ funnel }))).emails;
		setSaved(emails);
		const reviews = await Promise.all(emails.map((email, index) => marketingRequest<{ review: CampaignReview }>("/api/marketing/campaigns/review", json(campaign(email, index)))));
		setReview({
			...reviews[0].review,
			blockers: [...new Set(reviews.flatMap((item) => item.review.blockers))],
			warnings: [...new Set(reviews.flatMap((item) => item.review.warnings))],
		});
	});

	const schedule = () => run(async () => {
		// Checked again: a date that passed while the screen was open would be sent at once.
		if (early()) throw new Error("Uma das datas já passou. Ajuste e revise de novo.");
		let count = done;
		try {
			for (; count < saved!.length; count++) await marketingRequest("/api/marketing/campaigns", json(campaign(saved![count], count)));
		} catch (scheduleError) {
			setDone(count);
			setReview(null);
			throw new Error(`${count} de ${saved!.length} ficaram agendados. ${(scheduleError as Error).message}`);
		}
		onScheduled(count);
	});

	return (
		<div className="space-y-3">
			<label className="block space-y-1">
				<span className="block text-xs font-medium text-neutral-600">Lista que vai receber</span>
				<select className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm" value={listId} disabled={done > 0} onChange={(event) => { setListId(event.target.value); setReview(null); }}>
					<option value="">Escolha…</option>
					{lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
				</select>
			</label>
			{series.map(({ email }, index) => (
				<label key={index} className="block space-y-1">
					<span className="block truncate text-xs font-medium text-neutral-600">{index + 1}. {email.subject}{index < done ? " (agendado)" : ""}</span>
					<Input type="datetime-local" value={dates[index] ?? ""} disabled={index < done} onChange={(event) => { setDates((current) => current.map((date, position) => (position === index ? event.target.value : date))); setReview(null); }} />
				</label>
			))}
			{error && <p role="alert" className="text-sm text-red-700">{error}</p>}
			<Button type="button" variant="outline" disabled={busy} onClick={() => void check()}>{busy && !review ? "Revisando…" : "Revisar"}</Button>
			{review && (
				<div className="space-y-2 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
					<p className="font-medium">{review.recipients.toLocaleString("pt-BR")} pessoa(s) vão receber cada e-mail, contando a lista como está hoje.</p>
					{review.blockers.map((item) => <p key={item} className="text-red-700">✗ {item}</p>)}
					{review.warnings.map((item) => <p key={item} className="break-all text-amber-700">Atenção: {item}</p>)}
					<Button type="button" disabled={busy || review.blockers.length > 0} onClick={() => void schedule()}>Agendar {series.length - done} campanha(s)</Button>
				</div>
			)}
			<p className="text-xs text-neutral-500">Ao revisar, os e-mails são guardados em Modelos, onde você pode ajustar o texto. Cada campanha agendada pode ser pausada ou cancelada abaixo.</p>
		</div>
	);
}
