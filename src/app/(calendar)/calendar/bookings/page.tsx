"use client";

// Everyone who booked: by state, type and period, with cancel, absence and export of what is on screen.
import { useEffect, useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { BookingFilters, BookingListItem, BookingView } from "@/lib/booking/bookings-types";
import { bookingsCsv } from "@/lib/booking/export-utils";
import { BOOKING_VIEWS, bookedTypes, bookingsInView, filterBookings, viewOf } from "@/lib/booking/list-utils";
import { formatUserDate, getUserTimeZone, zonedDateFields } from "@/lib/time/utils";
import { WaitlistAndBlocks } from "./waitlist-blocks";
import { BookForClient } from "./book-for-client";

const NO_FILTERS: BookingFilters = { search: "", eventId: "", from: "", to: "" };
/** The most the API returns, newest meeting first. */
const LIST_LIMIT = 1000;
const dayOf = (iso: string) => zonedDateFields(new Date(iso), getUserTimeZone()).toISOString().slice(0, 10);

export default function BookingsPage() {
	const { t } = useLanguage();
	const [items, setItems] = useState<BookingListItem[] | null>(null);
	const [view, setView] = useState<BookingView>("upcoming");
	const [filters, setFilters] = useState<BookingFilters>(NO_FILTERS);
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

	const matching = filterBookings(items ?? [], filters, dayOf);
	const shown = bookingsInView(matching, view, now);
	const filtered = Object.values(filters).some(Boolean);
	const filter = (change: Partial<BookingFilters>) => setFilters((current) => ({ ...current, ...change }));

	function download() {
		const headers = ["bookings.csv.when", "bookings.csv.type", "bookings.csv.name", "bookings.csv.email", "bookings.csv.phone", "bookings.csv.guests", "bookings.csv.status", "bookings.csv.reason", "bookings.csv.details", "bookings.csv.created"] as const;
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([bookingsCsv(headers.map((key) => t(key)), shown, status, when)], { type: "text/csv;charset=utf-8" }));
		link.download = "reservas.csv";
		link.click();
		URL.revokeObjectURL(link.href);
	}

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-3xl space-y-4">
				<div className="flex flex-wrap items-center gap-2">
					<div role="group" className="flex w-full gap-1 overflow-x-auto rounded-xl bg-neutral-100 p-1 [scrollbar-width:none] sm:w-auto sm:flex-wrap [&::-webkit-scrollbar]:hidden">
						{BOOKING_VIEWS.map((value) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} className={clsx("shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", view === value ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600")}>{t(`bookings.view.${value}`)} ({bookingsInView(matching, value, now).length})</button>)}
					</div>
					<Input type="search" value={filters.search} onChange={(event) => filter({ search: event.target.value })} placeholder={t("bookings.search")} aria-label={t("bookings.search")} className="min-w-0 flex-1 basis-full sm:min-w-40 sm:basis-0" />
					<div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
						<Button type="button" variant="outline" disabled={!shown.length} onClick={download}>{t("bookings.export")}</Button>
						<Button type="button" onClick={() => setBooking(true)} className="bg-blue-600 text-white hover:bg-blue-500">{t("bookings.forClient")}</Button>
					</div>
				</div>
				<div className="grid grid-cols-2 items-end gap-2 text-xs text-neutral-600 sm:flex sm:flex-wrap">
					<label className="col-span-2 flex min-w-0 flex-col gap-1 sm:min-w-40 sm:flex-1">{t("bookings.filter.type")}
						<select value={filters.eventId} onChange={(event) => filter({ eventId: event.target.value })} className="h-9 rounded-md border border-neutral-200 bg-white px-2 text-sm text-neutral-900">
							<option value="">{t("bookings.filter.allTypes")}</option>
							{bookedTypes(items ?? []).map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
						</select>
					</label>
					<label className="flex min-w-0 flex-col gap-1">{t("bookings.filter.from")}<Input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => filter({ from: event.target.value })} /></label>
					<label className="flex min-w-0 flex-col gap-1">{t("bookings.filter.to")}<Input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => filter({ to: event.target.value })} /></label>
					{filtered && <Button type="button" variant="outline" className="col-span-2 sm:col-auto" onClick={() => setFilters(NO_FILTERS)}>{t("bookings.filter.clear")}</Button>}
				</div>
				{booking && <BookForClient onClose={() => setBooking(false)} onBooked={() => { setBooking(false); setView("upcoming"); setVersion((value) => value + 1); }} />}
				{message && <p role="alert" className="text-sm text-red-600">{message}</p>}
				{!items && !message && <p role="status" className="text-sm text-neutral-600">{t("bookings.loading")}</p>}
				{items?.length === LIST_LIMIT && <p className="text-xs text-neutral-500">{t("bookings.truncated", { count: LIST_LIMIT })}</p>}
				{items && !shown.length && <div className="space-y-3 rounded-2xl border border-neutral-200 p-6 text-sm text-neutral-600">
					<p>{t(!items.length ? "bookings.empty" : filtered ? "bookings.noMatch" : `bookings.none.${view}`)}</p>
					{!items.length ? <Link href="/booking" className="inline-block font-medium text-blue-700 hover:underline">{t("bookings.openTypes")}</Link> : filtered && <Button type="button" variant="outline" onClick={() => setFilters(NO_FILTERS)}>{t("bookings.filter.clear")}</Button>}
				</div>}
				{view === "pending" && <WaitlistAndBlocks version={version} onChanged={() => setVersion((value) => value + 1)} />}
				{shown.map((item) => (
					<article key={item.id} className="space-y-2 rounded-2xl border border-neutral-200 p-4 text-sm">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<p className="font-semibold text-neutral-900">{when(item.startsAt)}</p>
							<p className={clsx("text-xs font-medium", item.status === "confirmed" ? "text-green-700" : "text-neutral-500")}>{status(item.status)}</p>
						</div>
						<p className="break-words text-neutral-700">{item.eventName} · {t("bookings.duration", { minutes: Math.round((Date.parse(item.endsAt) - Date.parse(item.startsAt)) / 60_000) })}</p>
						{item.location && <p className="break-words text-neutral-600">{t("bookings.location")}: {/^https?:\/\/\S+$/i.test(item.location) ? <a href={item.location} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{item.location}</a> : item.location}</p>}
						{item.payment && <div className="space-y-1 rounded-lg bg-neutral-50 p-2 text-xs text-neutral-700"><p>{t(`payments.state.${item.payment.status}`)} · {new Intl.NumberFormat(undefined, { style: "currency", currency: item.payment.currency.toUpperCase() }).format(item.payment.amount / 100)}</p>{item.payment.error && <p className="text-red-700">{item.payment.error}</p>}{item.payment.status === "paid" && <p>{t("payments.manualRefund")}</p>}</div>}
						<p className="break-words text-neutral-900">{item.guestName} · <a href={`mailto:${item.guestEmail}`} className="text-blue-700 hover:underline">{item.guestEmail}</a>{item.phone && ` · ${item.phone}`}</p>
						{(item.details || item.guestEmails.length > 0) && <details>
							<summary className="cursor-pointer text-neutral-600">{t("bookings.details")}</summary>
							{item.guestEmails.length > 0 && <p className="mt-1 break-words text-neutral-700">{item.guestEmails.join(", ")}</p>}
							<p className="mt-1 whitespace-pre-wrap break-words text-neutral-700">{item.details}</p>
						</details>}
						{item.messages.length > 0 && <ul className="space-y-0.5 text-xs text-neutral-500">
							{item.messages.map((sent) => <li key={`${sent.kind}-${sent.minutes}-${sent.at}`} className={clsx(sent.status === "failed" && "text-red-600")}>
								{t(sent.kind === "payment" ? "payments.confirmation" : sent.kind === "sms" ? "bookings.sent.sms" : sent.kind === "followUp" ? "bookings.sent.followUp" : "bookings.sent.reminder")} · {when(sent.at)} · {t(sent.status === "failed" ? "bookings.sent.failed" : sent.status === "sent" ? "bookings.sent.ok" : "bookings.sent.pending")}{sent.status === "failed" && sent.error ? `: ${sent.error}` : ""}
							</li>)}
						</ul>}
						{item.cancelReason && <p className="break-words text-neutral-500">{t("bookings.csv.reason")}: {item.cancelReason}</p>}
						{item.status === "confirmed" && viewOf(item, now) === "upcoming" && (canceling === item.id ? <div className="space-y-2">
							<Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder={t("bookings.reasonHint")} aria-label={t("bookings.csv.reason")} />
							<div className="flex flex-wrap gap-2">
								<Button type="button" disabled={busy} onClick={() => void act(item.id, "cancel")} className="bg-red-600 text-white hover:bg-red-500">{t("bookings.confirmCancel")}</Button>
								<Button type="button" variant="outline" onClick={() => { setCanceling(""); setReason(""); }}>{t("bookings.keep")}</Button>
							</div>
						</div> : <Button type="button" variant="outline" onClick={() => { setCanceling(item.id); setReason(""); }}>{t("bookings.cancel")}</Button>)}
						{item.status === "canceled" && <Button type="button" variant="outline" disabled={busy || (!!item.payment && ["pending", "paid", "late_paid"].includes(item.payment.status))} onClick={() => { if (window.confirm(t("bookings.deleteConfirm"))) void act(item.id, "delete"); }} className="text-red-700">{t("bookings.delete")}</Button>}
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
						<button type="button" disabled={busy} onClick={() => { if (window.confirm(t("bookings.blockConfirm", { email: item.guestEmail }))) void act(item.id, "block"); }} className="text-xs text-neutral-500 hover:text-red-600 hover:underline">{t("bookings.block")}</button>
						{viewOf(item, now) === "past" && <Button type="button" variant="outline" disabled={busy} onClick={() => void act(item.id, item.status === "no_show" ? "attended" : "no_show")}>{t(item.status === "no_show" ? "bookings.attended" : "bookings.noShow")}</Button>}
					</article>
				))}
			</div>
		</div>
	);
}
