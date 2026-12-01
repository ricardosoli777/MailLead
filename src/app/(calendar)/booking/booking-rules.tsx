"use client";

// The scheduling rules of one booking type, and the days off that close all of them.
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { authFetch } from "@/lib/auth/client";
import type { BookingRules, TimeOff } from "@/lib/booking/rules-types";
import { MAX_TIME_OFF } from "@/lib/booking/rules-utils";
import type { TranslationKey } from "@/lib/i18n/types";
import type { BookingRulesCardProps } from "./booking-rules-types";

const cardClass = "space-y-3 rounded-2xl border border-neutral-200 p-4";
const FIELDS: { key: keyof BookingRules; label: TranslationKey; options: number[] }[] = [
	{ key: "noticeMinutes", label: "booking.rules.notice", options: [0, 60, 120, 240, 720, 1440, 2880, 4320, 10080] },
	{ key: "windowDays", label: "booking.rules.window", options: [7, 14, 30, 60, 90, 180] },
	{ key: "stepMinutes", label: "booking.rules.step", options: [15, 30, 45, 60, 90, 120] },
	{ key: "bufferBefore", label: "booking.rules.before", options: [0, 5, 10, 15, 30, 45, 60] },
	{ key: "bufferAfter", label: "booking.rules.after", options: [0, 5, 10, 15, 30, 45, 60] },
	{ key: "dailyLimit", label: "booking.rules.daily", options: [0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20] },
	{ key: "weeklyLimit", label: "booking.rules.weekly", options: [0, 1, 2, 3, 5, 10, 15, 20, 30, 50] },
	{ key: "monthlyLimit", label: "booking.rules.monthly", options: [0, 1, 2, 4, 5, 10, 20, 30, 50, 100] },
	{ key: "clientLimit", label: "booking.rules.client", options: [0, 1, 2, 3, 5, 10] },
	{ key: "bookedMin", label: "booking.rules.bookedMin", options: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
	{ key: "bookedMax", label: "booking.rules.bookedMax", options: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
	{ key: "fullDays", label: "booking.rules.fullDays", options: [0, 1, 2, 3, 4] },
	{ key: "changeNoticeMinutes", label: "booking.rules.change", options: [0, 60, 120, 240, 720, 1440, 2880, 10080] },
	{ key: "requireApproval", label: "booking.rules.approval", options: [0, 1] },
	{ key: "verifyEmail", label: "booking.rules.verify", options: [0, 1] },
	{ key: "waitlist", label: "booking.rules.waitlist", options: [0, 1] },
	{ key: "inviteOnly", label: "booking.rules.access", options: [0, 1] },
];

const BUSY: (keyof BookingRules)[] = ["bookedMin", "bookedMax", "fullDays"];

export function BookingRulesCard({ rules, onChange }: BookingRulesCardProps) {
	const { t } = useLanguage();

	function label(key: keyof BookingRules, value: number) {
		if (key === "dailyLimit" || key === "weeklyLimit" || key === "monthlyLimit" || key === "clientLimit") return value ? String(value) : t("booking.rules.noLimit");
		if (key === "requireApproval" || key === "verifyEmail" || key === "waitlist") return t(value ? "booking.rules.yes" : "booking.rules.no");
		if (key === "inviteOnly") return t(value ? "booking.rules.accessLink" : "booking.rules.accessOpen");
		if (key === "bookedMin" || key === "fullDays") return value ? String(value) : t("booking.rules.none");
		if (key === "bookedMax") return value ? String(value) : t("booking.rules.sameAsMin");
		if (key === "windowDays") return t("booking.rules.days", { count: value });
		const notice = key === "noticeMinutes" || key === "changeNoticeMinutes";
		if (notice && value >= 1440 && value % 1440 === 0) return t("booking.rules.days", { count: value / 1440 });
		if (notice && value >= 60 && value % 60 === 0) return t("booking.rules.hours", { count: value / 60 });
		return value ? t("booking.duration.min", { count: value }) : t("booking.rules.none");
	}

	// Labels of one or two lines still leave the lists of a row aligned.
	const grid = (fields: typeof FIELDS) => (
		<div className="grid gap-3 sm:grid-cols-2">
			{fields.map((field) => (
				<label key={field.key} className="flex flex-col justify-end text-sm font-medium text-neutral-700">
					{t(field.label)}
					<Select value={String(rules[field.key])} onChange={(event) => onChange({ ...rules, [field.key]: Number(event.target.value) })} containerClassName="mt-1 flex w-full" className="w-full">
						{/* A value saved by another client stays selectable. */}
						{[...new Set([...field.options, rules[field.key]])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>{label(field.key, value)}</option>)}
					</Select>
				</label>
			))}
		</div>
	);

	return (
		<>
			<div className={cardClass}>
				<p className="block text-sm font-semibold text-neutral-900">{t("booking.rules.title")}</p>
				{grid(FIELDS.filter((field) => !BUSY.includes(field.key)))}
			</div>
			<div className={cardClass}>
				<p className="block text-sm font-semibold text-neutral-900">{t("booking.rules.busyTitle")}</p>
				<p className="text-xs text-neutral-500">{t("booking.rules.busyHint")}</p>
				{grid(FIELDS.filter((field) => BUSY.includes(field.key)))}
			</div>
		</>
	);
}

export function TimeOffCard() {
	const { t } = useLanguage();
	const [periods, setPeriods] = useState<TimeOff[] | null>(null);
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/time-off")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as { periods: TimeOff[] };
				if (active) setPeriods(data.periods);
			})
			.catch(() => { if (active) setMessage(t("booking.timeOff.failed")); });
		return () => { active = false; };
	}, [t]);

	// Saved at once: days off belong to the person, not to the booking type being edited.
	async function save(next: TimeOff[]) {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch("/api/booking/time-off", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periods: next }) });
			if (!response.ok) throw new Error(String(response.status));
			setPeriods(((await response.json()) as { periods: TimeOff[] }).periods);
			setFrom("");
			setTo("");
		} catch {
			setMessage(t("booking.timeOff.failed"));
		} finally {
			setBusy(false);
		}
	}

	const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString();

	return (
		<div className={cardClass}>
			<p className="block text-sm font-semibold text-neutral-900">{t("booking.timeOff.title")}</p>
			<p className="text-xs text-neutral-500">{t("booking.timeOff.hint")}</p>
			{periods?.map((period, index) => (
				<div key={`${period.from}-${period.to}-${index}`} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-sm">
					<span>{period.from === period.to ? day(period.from) : `${day(period.from)} – ${day(period.to)}`}</span>
					<button type="button" disabled={busy} aria-label={t("booking.timeOff.remove", { date: day(period.from) })} onClick={() => void save(periods.filter((_, position) => position !== index))} className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100"><Trash2 className="h-4 w-4" /></button>
				</div>
			))}
			<div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
				<label className="min-w-0 flex-1 text-xs text-neutral-500">{t("calendar.from")}<Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1" /></label>
				<label className="min-w-0 flex-1 text-xs text-neutral-500">{t("calendar.to")}<Input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} className="mt-1" /></label>
				<Button type="button" variant="outline" className="col-span-2 w-full rounded-full sm:col-auto sm:w-auto" disabled={busy || !periods || !from || (!!to && to < from) || periods.length >= MAX_TIME_OFF} onClick={() => void save([...(periods ?? []), { from, to: to || from }])}><Plus className="mr-1 h-4 w-4" />{t("booking.editor.add")}</Button>
			</div>
			{message && <p role="alert" className="text-xs text-red-600">{message}</p>}
		</div>
	);
}
