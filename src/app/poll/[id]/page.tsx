"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { LanguageSelector } from "@/components/language-selector";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatUserDate, getUserTimeZone } from "@/lib/time/utils";
import type { PublicPoll } from "./types";

export default function PublicPollPage() {
	const { id } = useParams<{ id: string }>();
	const { t } = useLanguage();
	const [poll, setPoll] = useState<PublicPoll | null>(null);
	const [missing, setMissing] = useState(false);
	const [name, setName] = useState("");
	const [choices, setChoices] = useState<string[]>([]);
	const [done, setDone] = useState(false);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [zone, setZone] = useState("");

	const load = useCallback(() => fetch(`/api/public/poll/${encodeURIComponent(id)}`, { cache: "no-store" })
		.then(async (response) => {
			if (!response.ok) return setMissing(true);
			setPoll(((await response.json()) as { poll: PublicPoll }).poll);
			setZone(getUserTimeZone());
		})
		.catch(() => setMissing(true)), [id]);

	useEffect(() => { void load(); }, [load]);

	const when = (start: string) => formatUserDate(start, { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

	async function send() {
		setBusy(true);
		setError("");
		try {
			const response = await fetch(`/api/public/poll/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, choices }) });
			if (!response.ok) {
				setError(t(response.status === 429 ? "poll.tooMany" : response.status === 409 ? "poll.notAccepting" : "poll.failed"));
				if (response.status === 409) await load();
				return;
			}
			setDone(true);
			await load();
		} catch {
			setError(t("poll.failed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="min-h-dvh bg-neutral-50 px-4 py-8">
			<div className="mx-auto max-w-lg space-y-4">
				<div className="flex justify-end"><LanguageSelector /></div>
				{missing && <p role="alert" className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-700">{t("poll.notFound")}</p>}
				{poll && (
					<div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5">
						<div>
							{poll.hostName && <p className="text-sm text-neutral-500">{poll.hostName}</p>}
							<h1 className="break-words text-xl font-semibold text-neutral-900">{poll.title}</h1>
							<p className="text-sm text-neutral-500">{t("poll.minutes", { count: poll.durationMinutes })} · {zone}</p>
							{poll.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-neutral-700">{poll.description}</p>}
						</div>
						{poll.chosen && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800">{t("poll.chosen", { time: when(poll.chosen) })}</p>}
						{poll.closed && !poll.chosen && <p role="status" className="text-sm text-neutral-700">{t("poll.closedNotice")}</p>}
						{done && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{t("poll.thanks")}</p>}
						<form onSubmit={(event) => { event.preventDefault(); void send(); }} className="space-y-3">
							<fieldset className="space-y-2" disabled={poll.closed || done}>
								<legend className="mb-2 text-sm font-semibold text-neutral-900">{t("poll.pick")}</legend>
								{poll.options.map((option) => (
									<label key={option} className="flex min-h-11 items-center gap-3 rounded-xl border border-neutral-200 px-3 text-sm">
										<input type="checkbox" checked={choices.includes(option)} onChange={(event) => setChoices((current) => event.target.checked ? [...current, option] : current.filter((item) => item !== option))} />
										<span className="flex-1">{when(option)}</span>
										<span className="text-xs text-neutral-500">{t("poll.votes", { count: poll.counts[option] ?? 0 })}</span>
									</label>
								))}
							</fieldset>
							{!poll.closed && !done && <>
								<label htmlFor="poll-name" className="block text-sm font-medium text-neutral-900">{t("poll.yourName")}</label>
								<Input id="poll-name" value={name} maxLength={80} required autoComplete="name" onChange={(event) => setName(event.target.value)} />
								<p className="text-xs text-neutral-500">{t("poll.privacy")}</p>
								<Button type="submit" disabled={busy || !name.trim()}>{t("poll.send")}</Button>
							</>}
							{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
						</form>
					</div>
				)}
			</div>
		</main>
	);
}
