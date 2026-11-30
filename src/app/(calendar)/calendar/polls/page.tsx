"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/auth/client";
import type { OwnedPoll } from "@/lib/booking/polls-types";
import { MAX_OPTIONS, MIN_OPTIONS, tally } from "@/lib/booking/polls-utils";
import { formatUserDate, getUserTimeZone, parseUserDateTimeLocal } from "@/lib/time/utils";

const cardClass = "space-y-3 rounded-2xl border border-neutral-200 p-4";

export default function PollsPage() {
	const { t } = useLanguage();
	const [polls, setPolls] = useState<OwnedPoll[] | null>(null);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [duration, setDuration] = useState("30");
	const [times, setTimes] = useState<string[]>(["", ""]);
	const [busy, setBusy] = useState(false);

	const load = useCallback(() => authFetch("/api/booking/polls")
		.then(async (response) => {
			if (!response.ok) throw new Error(String(response.status));
			setPolls(((await response.json()) as { polls: OwnedPoll[] }).polls);
		})
		.catch(() => { toast.error(t("poll.failed")); }), [t]);

	useEffect(() => { void load(); }, [load]);

	const when = (start: string) => formatUserDate(start, { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
	const options = times.flatMap((value) => parseUserDateTimeLocal(value)?.toISOString() ?? []);

	async function call(method: string, body?: object, query = "") {
		setBusy(true);
		try {
			const response = await authFetch(`/api/booking/polls${query}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
			if (!response.ok) toast.error(t(method === "POST" && response.status === 400 ? "poll.invalid" : "poll.failed"));
			await load();
			return response.ok;
		} catch {
			toast.error(t("poll.failed"));
			return false;
		} finally {
			setBusy(false);
		}
	}

	async function create() {
		if (!(await call("POST", { title, description, durationMinutes: Number(duration), timeZone: getUserTimeZone(), options }))) return;
		setTitle("");
		setDescription("");
		setTimes(["", ""]);
	}

	async function copyLink(id: string) {
		try { await navigator.clipboard.writeText(`${window.location.origin}/poll/${id}`); toast.success(t("booking.linkCopied")); }
		catch { toast.error(t("booking.copyFailed")); }
	}

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-3xl space-y-4">
				<p className="text-sm text-neutral-600">{t("poll.intro")}</p>
				<form onSubmit={(event) => { event.preventDefault(); void create(); }} className={cardClass}>
					<label htmlFor="poll-title" className="block text-sm font-semibold text-neutral-900">{t("poll.title")}</label>
					<Input id="poll-title" value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)} />
					<label htmlFor="poll-description" className="block text-sm font-medium text-neutral-900">{t("poll.description")}</label>
					<Textarea id="poll-description" value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
					<label htmlFor="poll-duration" className="block text-sm font-medium text-neutral-900">{t("poll.duration")}</label>
					<Input id="poll-duration" type="number" min={5} max={480} value={duration} onChange={(event) => setDuration(event.target.value)} className="w-32" />
					<fieldset className="space-y-2">
						<legend className="mb-2 text-sm font-medium text-neutral-900">{t("poll.times", { zone: getUserTimeZone() })}</legend>
						{times.map((value, index) => (
							<div key={index} className="flex flex-wrap items-center gap-2">
								<Input type="datetime-local" aria-label={t("poll.timeNumber", { count: index + 1 })} value={value} onChange={(event) => setTimes((current) => current.map((item, at) => (at === index ? event.target.value : item)))} className="min-w-0 flex-1" />
								{times.length > MIN_OPTIONS && <Button type="button" variant="ghost" size="sm" onClick={() => setTimes((current) => current.filter((_, at) => at !== index))}>{t("poll.remove")}</Button>}
							</div>
						))}
						{times.length < MAX_OPTIONS && <Button type="button" variant="outline" size="sm" onClick={() => setTimes((current) => [...current, ""])}>{t("poll.addTime")}</Button>}
					</fieldset>
					<Button type="submit" disabled={busy || !title.trim() || options.length < MIN_OPTIONS}>{t("poll.create")}</Button>
				</form>

				{polls?.length === 0 && <p className="text-sm text-neutral-500">{t("poll.empty")}</p>}
				{polls?.map((poll) => {
					const counts = tally(poll.options, poll.votes);
					return (
						<section key={poll.id} className={cardClass} aria-label={poll.title}>
							<div className="flex flex-wrap items-center gap-2">
								<h2 className="min-w-0 flex-1 break-words text-base font-semibold text-neutral-900">{poll.title}</h2>
								<span className="text-xs text-neutral-500">{t(poll.closed ? "poll.closed" : "poll.open")} · {t("poll.answers", { count: poll.votes.length })}</span>
							</div>
							{poll.chosen && <p className="text-sm font-medium text-green-700">{t("poll.chosen", { time: when(poll.chosen) })}</p>}
							<ul className="space-y-2">
								{poll.options.map((option) => (
									<li key={option} className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-sm">
										<div className="min-w-0 flex-1">
											<p>{when(option)} · {t("poll.votes", { count: counts[option] })}</p>
											{counts[option] > 0 && <p className="break-words text-xs text-neutral-500">{poll.votes.filter((vote) => vote.choices.includes(option)).map((vote) => vote.name).join(", ")}</p>}
										</div>
										{!poll.chosen && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(t("poll.chooseConfirm", { time: when(option) }))) void call("PATCH", { id: poll.id, choose: option }); }}>{t("poll.choose")}</Button>}
									</li>
								))}
							</ul>
							{poll.votes.length > 0 && (
								<details className="text-sm">
									<summary className="cursor-pointer text-neutral-600">{t("poll.manageAnswers")}</summary>
									<ul className="mt-2 space-y-1">
										{poll.votes.map((vote) => (
											<li key={vote.id} className="flex items-center gap-2">
												<span className="min-w-0 flex-1 break-words">{vote.name}</span>
												<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void call("PATCH", { id: poll.id, removeVote: vote.id })}>{t("poll.remove")}</Button>
											</li>
										))}
									</ul>
								</details>
							)}
							<div className="flex flex-wrap gap-2">
								<Button type="button" size="sm" onClick={() => void copyLink(poll.id)}>{t("booking.copyLink")}</Button>
								<Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { if (!poll.chosen || window.confirm(t("poll.reopenConfirm"))) void call("PATCH", { id: poll.id, closed: !poll.closed }); }}>{t(poll.closed ? "poll.reopen" : "poll.close")}</Button>
								<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(t("poll.deleteConfirm", { name: poll.title }))) void call("DELETE", undefined, `?id=${encodeURIComponent(poll.id)}`); }}>{t("poll.delete")}</Button>
							</div>
						</section>
					);
				})}
			</div>
		</div>
	);
}
