"use client";

// Everyone who booked: coming, past and canceled, with search, cancel, absence and export.
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { BookingListItem } from "@/lib/booking/bookings-types";
import { bookingsCsv } from "@/lib/booking/export-utils";
import { formatUserDate } from "@/lib/time/utils";
import { WaitlistAndBlocks } from "./waitlist-blocks";
import { BookForClient } from "./book-for-client";

const VIEWS = ["awaitingPayment", "pending", "upcoming", "past", "canceled"] as const;
type View = (typeof VIEWS)[number];

function viewOf(item: BookingListItem, now: number): View {
	if (item.status === "canceled") return "canceled";
	if (item.status === "pending") return "pending";
	if (item.status === "awaiting_payment") return "awaitingPayment";
	return new Date(item.endsAt).getTime() >= now ? "upcoming" : "past";
}

export default function BookingsPage() {
	const { t } = useLanguage();
	const [items, setItems] = useState<BookingListItem[] | null>(null);
	const [view, setView] = useState<View>("upcoming");
	const [search, setSearch] = useState("");
	const [canceling, setCanceling] = useState("");
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [now] = useState(() => Date.now());
	const [booking, setBooking] = useState(false);

	const [version, setVersion] = useState(0);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/bookings")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as { bookings: BookingListItem[] };
				if (active) setItems(data.bookings);
			})
			.catch(() => { if (active) setMessage(t("bookings.failed")); });
		return () => { active = false; };
	}, [version, t]);

	async function act(id: string, action: "cancel" | "delete" | "no_show" | "attended" | "approve" | "decline" | "block") {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch(`/api/booking/bookings/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason }) });
			if (!response.ok) throw new Error(String(response.status));
			setCanceling("");
			setReason("");
			setVersion((value) => value + 1);
		} catch {
			setMessage(t("bookings.failed"));
		} finally {
			setBusy(false);
		}
	}

	const status = (value: BookingListItem["status"]) => value === "awaiting_payment" ? t("bookings.status.awaitingPayment") : value === "pending" ? t("bookings.status.pending") : t(value === "canceled" ? "bookings.status.canceled" : value === "no_show" ? "bookings.status.noShow" : "bookings.status.confirmed");
	const when = (iso: string) => formatUserDate(iso, { dateStyle: "medium", timeStyle: "short" });

	const needle = search.trim().toLowerCase();
	const matching = (items ?? []).filter((item) => !needle || [item.guestName, item.guestEmail, item.phone, item.eventName].some((value) => value.toLowerCase().includes(needle)));
	const shown = matching.filter((item) => viewOf(item, now) === view);
	// Coming meetings read soonest first; the rest newest first, as received.
	if (view === "upcoming" || view === "pending") shown.reverse();

	function download() {
		const headers = ["bookings.csv.when", "bookings.csv.type", "bookings.csv.name", "bookings.csv.email", "bookings.csv.phone", "bookings.csv.guests", "bookings.csv.status", "bookings.csv.reason", "bookings.csv.details", "bookings.csv.created"] as const;
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([bookingsCsv(headers.map((key) => t(key)), matching, status, when)], { type: "text/csv;charset=utf-8" }));
		link.download = "reservas.csv";
		link.click();
		URL.revokeObjectURL(link.href);
	}

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-3xl space-y-4">
				<div className="flex flex-wrap items-center gap-2">
					<div role="group" className="flex rounded-xl bg-neutral-100 p-1">
						{VIEWS.map((value) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} className={clsx("rounded-lg px-3 py-1.5 text-sm font-medium", view === value ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600")}>{t(`bookings.view.${value}`)} ({matching.filter((item) => viewOf(item, now) === value).length})</button>)}
					</div>
					<Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("bookings.search")} aria-label={t("bookings.search")} className="min-w-40 flex-1" />
					<Button type="button" variant="outline" disabled={!matching.length} onClick={download}>{t("bookings.export")}</Button>
					<Button type="button" onClick={() => setBooking(true)} className="bg-blue-600 text-white hover:bg-blue-500">{t("bookings.forClient")}</Button>
				</div>
				{booking && <BookForClient onClose={() => setBooking(false)} onBooked={() => { setBooking(false); setView("upcoming"); setVersion((value) => value + 1); }} />}
				{message && <p role="alert" className="text-sm text-red-600">{message}</p>}
				{items && !shown.length && <p className="rounded-2xl border border-neutral-200 p-6 text-sm text-neutral-600">{t(items.length ? "bookings.none" : "bookings.empty")}</p>}
				{view === "pending" && <WaitlistAndBlocks version={version} onChanged={() => setVersion((value) => value + 1)} />}
				{shown.map((item) => (
					<article key={item.id} className="space-y-2 rounded-2xl border border-neutral-200 p-4 text-sm">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<p className="font-semibold text-neutral-900">{when(item.startsAt)}</p>
							<p className={clsx("text-xs font-medium", item.status === "confirmed" ? "text-green-700" : "text-neutral-500")}>{status(item.status)}</p>
						</div>
						<p className="break-words text-neutral-700">{item.eventName}</p>
						{item.payment && <div className="space-y-1 rounded-lg bg-neutral-50 p-2 text-xs text-neutral-700"><p>{t(`payments.state.${item.payment.status}`)} · {new Intl.NumberFormat(undefined, { style: "currency", currency: item.payment.currency.toUpperCase() }).format(item.payment.amount / 100)}</p>{item.payment.error && <p className="text-red-700">{item.payment.error}</p>}{item.payment.status === "paid" && <p>{t("payments.manualRefund")}</p>}</div>}
						<p className="break-words text-neutral-900">{item.guestName} · <a href={`mailto:${item.guestEmail}`} className="text-blue-700 hover:underline">{item.guestEmail}</a>{item.phone && ` · ${item.phone}`}</p>
						{(item.details || item.guestEmails.length > 0) && <details>
							<summary className="cursor-pointer text-neutral-600">{t("bookings.details")}</summary>
							{item.guestEmails.length > 0 && <p className="mt-1 break-words text-neutral-700">{item.guestEmails.join(", ")}</p>}
							<p className="mt-1 whitespace-pre-wrap break-words text-neutral-700">{item.details}</p>
						</details>}
						{item.messages.length > 0 && <ul className="space-y-0.5 text-xs text-neutral-500">
							{item.messages.map((sent) => <li key={`${sent.kind}-${sent.minutes}-${sent.at}`} className={clsx(sent.status === "failed" && "text-red-600")}>
								{t(sent.kind === "payment" ? "payments.confirmation" : sent.kind === "followUp" ? "bookings.sent.followUp" : "bookings.sent.reminder")} · {when(sent.at)} · {t(sent.status === "failed" ? "bookings.sent.failed" : sent.status === "sent" ? "bookings.sent.ok" : "bookings.sent.pending")}{sent.status === "failed" && sent.error ? `: ${sent.error}` : ""}
							</li>)}
						</ul>}
						{item.cancelReason && <p className="break-words text-neutral-500">{t("bookings.csv.reason")}: {item.cancelReason}</p>}
						{item.status === "confirmed" && view === "upcoming" && (canceling === item.id ? <div className="space-y-2">
							<Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder={t("bookings.reasonHint")} aria-label={t("bookings.csv.reason")} />
							<div className="flex flex-wrap gap-2">
								<Button type="button" disabled={busy} onClick={() => void act(item.id, "cancel")} className="bg-red-600 text-white hover:bg-red-500">{t("bookings.confirmCancel")}</Button>
								<Button type="button" variant="outline" onClick={() => { setCanceling(""); setReason(""); }}>{t("bookings.keep")}</Button>
							</div>
						</div> : <Button type="button" variant="outline" onClick={() => { setCanceling(item.id); setReason(""); }}>{t("bookings.cancel")}</Button>)}
						{item.status === "canceled" && view === "canceled" && <Button type="button" variant="outline" disabled={busy || (!!item.payment && ["pending", "paid", "late_paid"].includes(item.payment.status))} onClick={() => { if (window.confirm(t("bookings.deleteConfirm"))) void act(item.id, "delete"); }} className="text-red-700">{t("bookings.delete")}</Button>}
						{item.status === "pending" && (canceling === item.id ? <div className="space-y-2">
							<Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder={t("bookings.reasonHint")} aria-label={t("bookings.csv.reason")} />
							<div className="flex flex-wrap gap-2">
								<Button type="button" disabled={busy} onClick={() => void act(item.id, "decline")} className="bg-red-600 text-white hover:bg-red-500">{t("bookings.confirmDecline")}</Button>
								<Button type="button" variant="outline" onClick={() => { setCanceling(""); setReason(""); }}>{t("bookings.keep")}</Button>
							</div>
						</div> : <div className="flex flex-wrap gap-2">
							<Button type="button" disabled={busy} onClick={() => void act(item.id, "approve")} className="bg-blue-600 text-white hover:bg-blue-500">{t("bookings.approve")}</Button>
							<Button type="button" variant="outline" onClick={() => { setCanceling(item.id); setReason(""); }}>{t("bookings.decline")}</Button>
						</div>)}
						<button type="button" disabled={busy} onClick={() => void act(item.id, "block")} className="text-xs text-neutral-500 hover:text-red-600 hover:underline">{t("bookings.block")}</button>
						{view === "past" && item.status !== "canceled" && <Button type="button" variant="outline" disabled={busy} onClick={() => void act(item.id, item.status === "no_show" ? "attended" : "no_show")}>{t(item.status === "no_show" ? "bookings.attended" : "bookings.noShow")}</Button>}
					</article>
				))}
			</div>
		</div>
	);
}
