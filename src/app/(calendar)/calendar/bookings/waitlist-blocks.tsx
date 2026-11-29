"use client";

// Who waits for a place, and who cannot book at all.
import { useEffect, useState } from "react";
import { Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/auth/client";
import { formatUserDate } from "@/lib/time/utils";
import type { WaitlistAndBlocksProps, WaitlistItem } from "./waitlist-blocks-types";

export function WaitlistAndBlocks({ version, onChanged }: WaitlistAndBlocksProps) {
	const { t } = useLanguage();
	const [entries, setEntries] = useState<WaitlistItem[]>([]);
	const [blocks, setBlocks] = useState("");
	const [message, setMessage] = useState("");

	useEffect(() => {
		let active = true;
		void Promise.all([authFetch("/api/booking/waitlist"), authFetch("/api/booking/blocks")]).then(async ([waitlist, blocked]) => {
			if (!waitlist.ok || !blocked.ok) throw new Error();
			const [{ entries: list }, { blocks: saved }] = [await waitlist.json() as { entries: WaitlistItem[] }, await blocked.json() as { blocks: string[] }];
			if (active) { setEntries(list); setBlocks(saved.join("\n")); }
		}).catch(() => { if (active) setMessage(t("bookings.failed")); });
		return () => { active = false; };
	}, [version, t]);

	async function remove(key: string) {
		const response = await authFetch(`/api/booking/waitlist?key=${encodeURIComponent(key)}`, { method: "DELETE" });
		if (response.ok) onChanged(); else setMessage(t("bookings.failed"));
	}

	async function saveBlocks() {
		setMessage("");
		const response = await authFetch("/api/booking/blocks", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blocks: blocks.split("\n") }) });
		if (!response.ok) { setMessage(t("bookings.failed")); return; }
		setBlocks(((await response.json()) as { blocks: string[] }).blocks.join("\n"));
		setMessage(t("bookings.blocksSaved"));
	}

	return (
		<div className="grid gap-4 md:grid-cols-2">
			<section className="space-y-2 rounded-2xl border border-neutral-200 p-4 text-sm">
				<p className="font-semibold text-neutral-900">{t("bookings.waitlist")} ({entries.length})</p>
				{!entries.length && <p className="text-neutral-500">{t("bookings.waitlistEmpty")}</p>}
				{entries.map((entry) => <div key={entry.key} className="flex items-start justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2">
					<span className="min-w-0 break-words">{entry.name} · {entry.email}<br /><span className="text-xs text-neutral-500">{entry.eventName} · {formatUserDate(entry.createdAt, { dateStyle: "short" })}</span></span>
					<button type="button" aria-label={t("bookings.remove")} onClick={() => void remove(entry.key)} className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100"><Trash2 className="h-4 w-4" /></button>
				</div>)}
			</section>
			<section className="space-y-2 rounded-2xl border border-neutral-200 p-4 text-sm">
				<p className="font-semibold text-neutral-900">{t("bookings.blocks")}</p>
				<p className="text-xs text-neutral-500">{t("bookings.blocksHint")}</p>
				<Textarea value={blocks} onChange={(event) => setBlocks(event.target.value)} rows={5} aria-label={t("bookings.blocks")} placeholder={"pessoa@exemplo.com\n@dominio.com\n+55 11 99999-0000"} />
				<Button type="button" variant="outline" onClick={() => void saveBlocks()}>{t("bookings.blocksSave")}</Button>
				{message && <p role="status" className="text-xs text-neutral-600">{message}</p>}
			</section>
		</div>
	);
}
