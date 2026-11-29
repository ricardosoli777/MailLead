"use client";

// The owner picks a type, a free time and the client's details.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DialogFrame } from "@/components/dialog-frame";
import { X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/auth/client";
import { formatUserDate } from "@/lib/time/utils";
import type { BookForClientProps } from "./book-for-client-types";

export function BookForClient({ onClose, onBooked }: BookForClientProps) {
	const { t, locale } = useLanguage();
	const [types, setTypes] = useState<{ id: string; name: string; enabled: boolean }[]>([]);
	const [eventId, setEventId] = useState("");
	const [slots, setSlots] = useState<{ startsAt: string }[] | null>(null);
	const [day, setDay] = useState("");
	const [startsAt, setStartsAt] = useState("");
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [notes, setNotes] = useState("");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking").then(async (response) => {
			if (!response.ok) throw new Error();
			const data = (await response.json()) as { events: { id: string; name: string; enabled: boolean; isTemplate?: boolean }[] };
			if (active) setTypes(data.events.filter((event) => event.enabled && !event.isTemplate));
		}).catch(() => { if (active) setMessage(t("bookings.failed")); });
		return () => { active = false; };
	}, [t]);

	useEffect(() => {
		let active = true;
		if (eventId) void authFetch(`/api/booking/${eventId}/slots`).then(async (response) => {
			if (!response.ok) throw new Error();
			const data = (await response.json()) as { slots: { startsAt: string }[] };
			if (active) setSlots(data.slots);
		}).catch(() => { if (active) setMessage(t("bookings.failed")); });
		return () => { active = false; };
	}, [eventId, t]);

	const dayOf = (iso: string) => formatUserDate(iso, { weekday: "short", day: "numeric", month: "short" });
	const days = [...new Set((slots ?? []).map((slot) => dayOf(slot.startsAt)))];
	const chosenDay = days.includes(day) ? day : days[0] ?? "";

	async function book() {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch("/api/booking/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, startsAt, name, email, notes, locale }) });
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? t("bookings.failed"));
			onBooked();
		} catch (cause) {
			setMessage(cause instanceof Error ? cause.message : t("bookings.failed"));
		} finally {
			setBusy(false);
		}
	}

	return createPortal(
		<div className="dialog-overlay fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-black/40 p-4" onPointerDown={(press) => { if (press.target === press.currentTarget) onClose(); }}>
			<DialogFrame label={t("bookings.forClient")} onClose={onClose} className="dialog-content max-h-[calc(100vh-4rem)] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
				<div className="flex items-start gap-3">
					<h2 className="min-w-0 flex-1 text-lg font-semibold text-neutral-900">{t("bookings.forClient")}</h2>
					<button type="button" aria-label={t("public.close")} onClick={onClose} className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
				</div>
				<p className="text-xs text-neutral-500">{t("bookings.forClientHint")}</p>
				<Select aria-label={t("bookings.csv.type")} value={eventId} onChange={(change) => { setEventId(change.target.value); setSlots(null); setStartsAt(""); }} className="w-full">
					<option value="">{t("bookings.chooseType")}</option>
					{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
				</Select>
				{slots && !slots.length && <p className="text-sm text-neutral-600">{t("public.noTimesDate")}</p>}
				{slots && slots.length > 0 && <>
					<div className="flex flex-wrap gap-1.5">{days.map((value) => <button key={value} type="button" aria-pressed={value === chosenDay} onClick={() => { setDay(value); setStartsAt(""); }} className={value === chosenDay ? "rounded-lg bg-neutral-900 px-2.5 py-1 text-xs text-white" : "rounded-lg bg-neutral-100 px-2.5 py-1 text-xs"}>{value}</button>)}</div>
					<div className="flex flex-wrap gap-1.5">{slots.filter((slot) => dayOf(slot.startsAt) === chosenDay).map((slot) => <button key={slot.startsAt} type="button" aria-pressed={slot.startsAt === startsAt} onClick={() => setStartsAt(slot.startsAt)} className={slot.startsAt === startsAt ? "w-16 rounded-lg bg-blue-600 py-1.5 text-xs text-white" : "w-16 rounded-lg bg-neutral-100 py-1.5 text-xs hover:bg-neutral-200"}>{formatUserDate(slot.startsAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</button>)}</div>
				</>}
				<label className="block text-sm font-medium text-neutral-700">{t("bookings.csv.name")}<Input value={name} onChange={(change) => setName(change.target.value)} maxLength={120} className="mt-1" /></label>
				<label className="block text-sm font-medium text-neutral-700">{t("bookings.csv.email")}<Input type="email" value={email} onChange={(change) => setEmail(change.target.value)} maxLength={254} className="mt-1" /></label>
				<label className="block text-sm font-medium text-neutral-700">{t("public.notes")}<Textarea value={notes} onChange={(change) => setNotes(change.target.value)} maxLength={2000} rows={3} className="mt-1" /></label>
				{message && <p role="alert" className="text-sm text-red-600">{message}</p>}
				<Button type="button" disabled={busy || !startsAt || !name.trim() || !email.trim()} onClick={() => void book()} className="w-full bg-blue-600 text-white hover:bg-blue-500">{t("bookings.forClientBook")}</Button>
			</DialogFrame>
		</div>,
		document.body,
	);
}
