"use client";

// Saved schedules and the dates that have hours of their own.
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { authFetch } from "@/lib/auth/client";
import type { SavedSchedule, SpecificDate } from "@/lib/booking/hours-types";
import { MAX_SPECIFIC_DATES, readDates, sameHours } from "@/lib/booking/hours-utils";
import type { BookingForm } from "./types";

const cardClass = "space-y-3 rounded-2xl border border-neutral-200 p-4";
const titleClass = "block text-sm font-semibold text-neutral-900";

export function SavedScheduleCard({ form, onChange }: { form: BookingForm; onChange: (form: BookingForm) => void }) {
	const { t } = useLanguage();
	const [schedules, setSchedules] = useState<SavedSchedule[] | null>(null);
	const [name, setName] = useState("");
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const [usage, setUsage] = useState<Record<string, number>>({});
	const linked = schedules?.find((item) => item.id === form.scheduleId);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/schedules")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as { schedules: SavedSchedule[]; usage?: Record<string, number> };
				if (active) { setSchedules(data.schedules); setUsage(data.usage ?? {}); }
			})
			.catch(() => { if (active) setMessage(t("booking.schedules.failed")); });
		return () => { active = false; };
	}, [t]);

	async function send(url: string, init: RequestInit) {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch(url, init);
			if (!response.ok) throw new Error(String(response.status));
			const data = (await response.json()) as { schedules: SavedSchedule[]; schedule?: SavedSchedule; applied?: number };
			setSchedules(data.schedules);
			return data;
		} catch {
			setMessage(t("booking.schedules.failed"));
			return null;
		} finally {
			setBusy(false);
		}
	}

	const put = (body: object) => send("/api/booking/schedules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

	function use(id: string) {
		const schedule = schedules?.find((item) => item.id === id);
		onChange(schedule ? { ...form, scheduleId: id, weekdays: schedule.weekdays, timeRanges: schedule.timeRanges } : { ...form, scheduleId: "" });
		setMessage("");
	}

	async function create() {
		const data = await put({ name, weekdays: form.weekdays, timeRanges: form.timeRanges });
		if (!data?.schedule) return;
		setName("");
		onChange({ ...form, scheduleId: data.schedule.id, timeRanges: data.schedule.timeRanges });
		setMessage(t("booking.schedules.created"));
	}

	async function update(schedule: SavedSchedule) {
		if (!window.confirm(t("booking.schedules.confirmUpdate", { name: schedule.name, count: usage[schedule.id] ?? 0 }))) return;
		const data = await put({ id: schedule.id, name: schedule.name, weekdays: form.weekdays, timeRanges: form.timeRanges });
		if (data) setMessage(t("booking.schedules.updated", { count: data.applied ?? 0 }));
	}

	async function remove(id: string) {
		if (await send(`/api/booking/schedules?id=${encodeURIComponent(id)}`, { method: "DELETE" })) onChange({ ...form, scheduleId: "" });
	}

	return (
		<div className={cardClass}>
			<p className={titleClass}>{t("booking.schedules.title")}</p>
			<p className="text-xs text-neutral-500">{t("booking.schedules.hint")}</p>
			<Select aria-label={t("booking.schedules.title")} value={linked ? linked.id : ""} onChange={(event) => use(event.target.value)} className="w-full">
				<option value="">{t("booking.schedules.own")}</option>
				{schedules?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
			</Select>
			{linked && (
				<div className="flex flex-wrap items-center gap-2">
					{!sameHours(form, linked) && <Button type="button" variant="outline" disabled={busy} onClick={() => void update(linked)} className="h-8 rounded-full px-3 text-xs">{t("booking.schedules.update")}</Button>}
					<button type="button" disabled={busy} onClick={() => void remove(linked.id)} className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" />{t("booking.schedules.remove")}</button>
				</div>
			)}
			{linked && <p className="text-xs text-neutral-500">{t("booking.schedules.usedBy", { count: usage[linked.id] ?? 0 })}</p>}
			{linked && !sameHours(form, linked) && <p role="status" className="text-xs text-amber-700">{t("booking.schedules.differs", { name: linked.name })}</p>}
			<p className="text-xs text-neutral-500">{t("booking.schedules.order")}</p>
			<div className="flex gap-2">
				<Input value={name} maxLength={60} aria-label={t("booking.schedules.name")} placeholder={t("booking.schedules.name")} onChange={(event) => setName(event.target.value)} className="min-w-0 flex-1" />
				<Button type="button" variant="outline" disabled={busy || !name.trim() || !form.weekdays.length} onClick={() => void create()}>{t("booking.schedules.save")}</Button>
			</div>
			{message && <p role="status" className="text-xs text-neutral-600">{message}</p>}
		</div>
	);
}

export function SpecificDatesCard({ dates, onChange }: { dates: SpecificDate[]; onChange: (dates: SpecificDate[]) => void }) {
	const { t, locale } = useLanguage();
	const [date, setDate] = useState("");
	const [start, setStart] = useState("09:00");
	const [end, setEnd] = useState("12:00");
	const [closed, setClosed] = useState(false);
	const [problem, setProblem] = useState(false);
	const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });

	// A second range on a listed date joins it, so one day can have several.
	function add() {
		const current = dates.find((item) => item.date === date);
		const ranges = closed ? [] : [...(current?.ranges ?? []), { startTime: start, endTime: end }];
		const next = readDates([...dates.filter((item) => item.date !== date), { date, ranges }]);
		setProblem(!next);
		if (next) onChange(next);
	}

	return (
		<div className={cardClass}>
			<p className={titleClass}>{t("booking.dates.title")}</p>
			<p className="text-xs text-neutral-500">{t("booking.dates.hint")}</p>
			{dates.map((item) => (
				<div key={item.date} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-sm">
					<span>{day(item.date)}: {item.ranges.length ? item.ranges.map((range) => `${range.startTime}–${range.endTime}`).join(", ") : t("calendar.closed")}</span>
					<button type="button" aria-label={t("booking.timeOff.remove", { date: day(item.date) })} onClick={() => onChange(dates.filter((other) => other.date !== item.date))} className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-200"><Trash2 className="h-4 w-4" /></button>
				</div>
			))}
			<label className="block text-xs text-neutral-500">{t("booking.dates.date")}<Input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1" /></label>
			<label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-700"><input type="checkbox" checked={closed} onChange={(event) => setClosed(event.target.checked)} className="h-4 w-4 accent-blue-600" />{t("booking.dates.closed")}</label>
			{!closed && (
				<div className="flex gap-2">
					<label className="min-w-0 flex-1 text-xs text-neutral-500">{t("calendar.from")}<Input type="time" step={900} value={start} onChange={(event) => setStart(event.target.value)} className="mt-1" /></label>
					<label className="min-w-0 flex-1 text-xs text-neutral-500">{t("calendar.to")}<Input type="time" step={900} value={end} onChange={(event) => setEnd(event.target.value)} className="mt-1" /></label>
				</div>
			)}
			<button type="button" disabled={!date || dates.length >= MAX_SPECIFIC_DATES} onClick={add} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-600 disabled:opacity-50"><Plus className="h-4 w-4" />{t("booking.dates.add")}</button>
			{problem && <p role="alert" className="text-xs text-red-600">{t("booking.dates.invalid")}</p>}
		</div>
	);
}
