"use client";

// What the secret link in a confirmation opens: move or cancel that one meeting.
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import clsx from "clsx";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelector } from "@/components/language-selector";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ManagedBooking } from "@/lib/booking/bookings-types";
import { formatUserDate, getUserTimeZone } from "@/lib/time/utils";

type State = { booking: ManagedBooking; canChange: boolean; canMove: boolean; slots: { startsAt: string }[] };

export default function ManageBookingPage() {
	const { t } = useLanguage();
	const token = String(useParams().token ?? "");
	const endpoint = `/api/public/manage/${encodeURIComponent(token)}`;
	const [state, setState] = useState<State | null>(null);
	const [missing, setMissing] = useState(false);
	const [mode, setMode] = useState<"" | "move" | "cancel">("");
	const [day, setDay] = useState("");
	const [slot, setSlot] = useState("");
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");

	const [version, setVersion] = useState(0);

	useEffect(() => {
		let active = true;
		void fetch(endpoint)
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as State;
				if (active) setState(data);
			})
			.catch(() => { if (active) setMissing(true); });
		return () => { active = false; };
	}, [endpoint, version]);

	async function send(action: "cancel" | "reschedule") {
		setBusy(true);
		setMessage("");
		try {
			const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, startsAt: slot, reason }) });
			setMessage(t(response.ok ? (action === "cancel" ? "manage.canceled" : "manage.moved") : response.status === 409 ? "manage.unavailableTime" : "manage.failed"));
			if (response.ok) setMode("");
			setSlot("");
			setVersion((value) => value + 1);
		} catch {
			setMessage(t("manage.failed"));
		} finally {
			setBusy(false);
		}
	}

	const zone = getUserTimeZone();
	const full = (iso: string) => formatUserDate(iso, { dateStyle: "full", timeStyle: "short", timeZone: zone });
	const dayOf = (iso: string) => formatUserDate(iso, { weekday: "long", day: "numeric", month: "long", timeZone: zone });
	const days = [...new Set((state?.slots ?? []).map((item) => dayOf(item.startsAt)))];
	const chosenDay = days.includes(day) ? day : days[0] ?? "";
	const booking = state?.booking;

	return (
		<main className="flex min-h-dvh flex-col items-center bg-white px-4 py-8 text-neutral-900">
			<div className="w-full max-w-lg space-y-4">
				{missing && <p className="rounded-2xl border border-neutral-200 p-6 text-sm text-neutral-600">{t("manage.notFound")}</p>}
				{booking && state && <section className="space-y-3 rounded-2xl border border-neutral-200 p-5">
					<h1 className="break-words text-xl font-semibold">{booking.eventName}</h1>
					<p className="text-sm text-neutral-700">{booking.hostName}</p>
					<p className={clsx("text-sm font-medium", booking.status === "canceled" && "text-neutral-500 line-through")}>{full(booking.startsAt)}</p>
					<p className="text-xs text-neutral-500">{zone.replaceAll("_", " ")}</p>
					{booking.location && <p className="break-all text-sm text-neutral-700">{booking.location}</p>}
					{booking.status === "canceled" && <p className="text-sm font-medium text-red-600">{t("bookings.status.canceled")}</p>}
					{message && <p role="status" className="text-sm text-blue-700">{message}</p>}
					{booking.status === "confirmed" && !state.canChange && <p className="text-sm text-neutral-600">{t("manage.closed")}</p>}
					{state.canChange && mode === "" && <div className="flex flex-wrap gap-2 pt-2">
						{state.canMove && <Button type="button" onClick={() => setMode("move")} className="bg-blue-600 text-white hover:bg-blue-500">{t("manage.reschedule")}</Button>}
						<Button type="button" variant="outline" onClick={() => setMode("cancel")}>{t("bookings.cancel")}</Button>
					</div>}
					{state.canMove && mode === "move" && <div className="space-y-3 border-t border-neutral-200 pt-3">
						{!days.length && <p className="text-sm text-neutral-600">{t("public.noTimesDate")}</p>}
						<div className="flex flex-wrap gap-2">{days.map((value) => <button key={value} type="button" aria-pressed={value === chosenDay} onClick={() => { setDay(value); setSlot(""); }} className={clsx("rounded-lg px-3 py-1.5 text-sm", value === chosenDay ? "bg-neutral-900 text-white" : "bg-neutral-100")}>{value}</button>)}</div>
						<div className="flex flex-wrap gap-2">{state.slots.filter((item) => dayOf(item.startsAt) === chosenDay).map((item) => <button key={item.startsAt} type="button" aria-pressed={item.startsAt === slot} onClick={() => setSlot(item.startsAt)} className={clsx("w-20 rounded-xl py-2 text-sm font-medium", item.startsAt === slot ? "bg-blue-600 text-white" : "bg-neutral-100 hover:bg-neutral-200")}>{formatUserDate(item.startsAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone })}</button>)}</div>
						<div className="flex flex-wrap gap-2">
							<Button type="button" disabled={busy || !slot} onClick={() => void send("reschedule")} className="bg-blue-600 text-white hover:bg-blue-500">{t("manage.confirmMove")}</Button>
							<Button type="button" variant="outline" onClick={() => setMode("")}>{t("bookings.keep")}</Button>
						</div>
					</div>}
					{state.canChange && mode === "cancel" && <div className="space-y-3 border-t border-neutral-200 pt-3">
						<label className="block text-sm font-medium text-neutral-700">{t("bookings.reasonHint")}<Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={3} className="mt-2" /></label>
						<div className="flex flex-wrap gap-2">
							<Button type="button" disabled={busy} onClick={() => void send("cancel")} className="bg-red-600 text-white hover:bg-red-500">{t("bookings.confirmCancel")}</Button>
							<Button type="button" variant="outline" onClick={() => setMode("")}>{t("bookings.keep")}</Button>
						</div>
					</div>}
				</section>}
				<div className="mx-auto w-44"><LanguageSelector /></div>
			</div>
		</main>
	);
}
