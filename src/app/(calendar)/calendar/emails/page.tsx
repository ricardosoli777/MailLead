"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { getUserTimeZone } from "@/lib/time/utils";
import { defaultConfirmation, buildBookingConfirmation, BOOKING_TEMPLATE_PLACEHOLDERS } from "@/lib/booking/confirmation-utils";
import { buildFollowUp, buildReminder, defaultFollowUp, BOOKING_EMAIL_PLACEHOLDERS, FOLLOW_UP_OPTIONS, FOLLOW_UP_PLACEHOLDERS, MAX_REMINDERS, REMINDER_OPTIONS } from "@/lib/booking/notify-utils";
import { buildNotice } from "@/lib/booking/notices-utils";
import { DEFAULT_NOTIFY } from "@/lib/booking/notify-utils";
import type { BookingNotify, BookingNoticeKind } from "@/lib/booking/notify-types";
import type { TranslationKey } from "@/lib/i18n/types";

type EmailType = "confirmation" | "reminder" | "canceled" | "rescheduled" | "pending" | "declined" | "followUp";
type BookingType = { id: string; name: string; confirmationSubject: string; confirmationBody: string; notify: BookingNotify };
type Draft = { confirmationSubject: string; confirmationBody: string; notify: BookingNotify };
type Message = { subject: string; body: string };

const EMAIL_TYPES: EmailType[] = ["confirmation", "reminder", "canceled", "rescheduled", "pending", "declined", "followUp"];
const NOTICE_TYPES: BookingNoticeKind[] = ["canceled", "rescheduled", "pending", "declined"];
const cloneNotify = (notify?: BookingNotify): BookingNotify => JSON.parse(JSON.stringify(notify ?? DEFAULT_NOTIFY)) as BookingNotify;
const EMPTY_DRAFT = (): Draft => ({ confirmationSubject: "", confirmationBody: "", notify: cloneNotify() });

function draftFrom(type: BookingType): Draft {
	return { confirmationSubject: type.confirmationSubject ?? "", confirmationBody: type.confirmationBody ?? "", notify: cloneNotify(type.notify) };
}

function sampleContent(locale: string) {
	const startsAt = new Date(Date.now() + 86_400_000);
	const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
	return { locale, eventName: "Sessão de exemplo", hostName: "Seu nome", guestName: "Nome da pessoa", guestEmail: "cliente@exemplo.com", location: "Google Meet", notes: "", startsAt, endsAt, timeZone: getUserTimeZone() };
}

export default function CalendarEmailsPage() {
	const { t, locale } = useLanguage();
	const [types, setTypes] = useState<BookingType[]>([]);
	const [selectedId, setSelectedId] = useState("");
	const [activeType, setActiveType] = useState<EmailType>("confirmation");
	const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState("");
	const [error, setError] = useState(false);
	const bodyRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking").then(async (response) => {
			if (!response.ok) throw new Error(String(response.status));
			const data = await response.json() as { events?: BookingType[] };
			if (!active) return;
			const items = data.events ?? [];
			setTypes(items);
			setSelectedId(items[0]?.id ?? "");
			if (items[0]) setDraft(draftFrom(items[0]));
		}).catch(() => { if (active) { setError(true); setMessage(t("calendar.emails.loadFailed")); } })
			.finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [t]);

	const selected = types.find((item) => item.id === selectedId);
	const sample = useMemo(() => sampleContent(locale), [locale]);
	const noticeKind = NOTICE_TYPES.includes(activeType as BookingNoticeKind) ? activeType as BookingNoticeKind : null;
	const currentMessage = useMemo<Message>(() => {
		if (activeType === "confirmation") {
			const result = buildBookingConfirmation(sample, locale, { subject: draft.confirmationSubject, body: draft.confirmationBody });
			return { subject: result.subject, body: result.text };
		}
		if (activeType === "reminder") {
			const result = buildReminder(sample, draft.notify);
			return { subject: result.subject, body: result.text };
		}
		if (activeType === "followUp") {
			const result = buildFollowUp(sample, draft.notify);
			return { subject: result.subject, body: result.text };
		}
		const result = buildNotice({ ...sample, kind: noticeKind ?? "canceled", by: "host", to: "guest", reason: "Ajuste de agenda", manageLink: noticeKind === "rescheduled" ? "https://exemplo.com/gerenciar" : undefined }, draft.notify);
		return { subject: result.subject, body: result.text };
	}, [activeType, draft, locale, noticeKind, sample]);

	function selectType(id: string) {
		setSelectedId(id);
		const item = types.find((type) => type.id === id);
		if (item) setDraft(draftFrom(item));
		setMessage("");
	}

	function setMessageDraft(value: Message) {
		if (activeType === "confirmation") setDraft((current) => ({ ...current, confirmationSubject: value.subject, confirmationBody: value.body }));
		else if (activeType === "reminder") setDraft((current) => ({ ...current, notify: { ...current.notify, reminderSubject: value.subject, reminderBody: value.body } }));
		else if (activeType === "followUp") setDraft((current) => ({ ...current, notify: { ...current.notify, followUpSubject: value.subject, followUpBody: value.body } }));
		else if (noticeKind) setDraft((current) => ({ ...current, notify: { ...current.notify, notices: { ...current.notify.notices, [noticeKind]: { subject: value.subject, body: value.body } } } }));
	}

	function insertPlaceholder(name: string) {
		const field = bodyRef.current;
		if (!field) return;
		const token = `{${name}}`;
		const start = field.selectionStart;
		const end = field.selectionEnd;
		const body = currentMessage.body;
		setMessageDraft({ ...currentMessage, body: body.slice(0, start) + token + body.slice(end) });
		requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + token.length, start + token.length); });
	}

	async function save() {
		if (!selected) return;
		setSaving(true);
		setMessage("");
		try {
			const response = await authFetch(`/api/booking/${selected.id}/emails`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmationSubject: draft.confirmationSubject, confirmationBody: draft.confirmationBody, notify: draft.notify }) });
			if (!response.ok) throw new Error(String(response.status));
			setTypes((items) => items.map((item) => item.id === selected.id ? { ...item, ...draft } : item));
			setMessage(t("calendar.emails.saved"));
			setError(false);
		} catch {
			setMessage(t("calendar.emails.saveFailed"));
			setError(true);
		} finally { setSaving(false); }
	}

	const label = (key: EmailType) => t(`calendar.emails.type.${key}` as TranslationKey);
	const value = activeType === "confirmation" ? { subject: draft.confirmationSubject, body: draft.confirmationBody }
		: activeType === "reminder" ? { subject: draft.notify.reminderSubject, body: draft.notify.reminderBody }
		: activeType === "followUp" ? { subject: draft.notify.followUpSubject, body: draft.notify.followUpBody }
		: draft.notify.notices[noticeKind ?? "canceled"];
	const reminderFallback = buildReminder(sample);
	const noticeFallback = buildNotice({ ...sample, kind: noticeKind ?? "canceled", by: "host", to: "guest", reason: "Ajuste de agenda", manageLink: noticeKind === "rescheduled" ? "https://exemplo.com/gerenciar" : undefined });
	const fallback: Message = activeType === "confirmation" ? defaultConfirmation(locale)
		: activeType === "reminder" ? { subject: reminderFallback.subject, body: reminderFallback.text }
		: activeType === "followUp" ? defaultFollowUp(locale)
		: { subject: noticeFallback.subject, body: noticeFallback.text };
	const placeholders = activeType === "confirmation" ? BOOKING_TEMPLATE_PLACEHOLDERS
		: activeType === "reminder" ? ["guestName", "eventName", "hostName", "when", "location"]
		: activeType === "followUp" ? FOLLOW_UP_PLACEHOLDERS : BOOKING_EMAIL_PLACEHOLDERS;

	return <div className="flex h-full min-h-0 flex-col overflow-hidden">
		<div className="shrink-0 border-b border-neutral-200 px-4 py-4 md:px-6">
			<div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-3">
				<div><h2 className="text-lg font-semibold text-neutral-900">{t("calendar.emails.title")}</h2><p className="mt-1 max-w-2xl text-sm text-neutral-500">{t("calendar.emails.description")}</p></div>
				{types.length > 0 && <Button type="button" disabled={saving || loading} onClick={() => void save()} className="bg-blue-600 text-white hover:bg-blue-500">{saving ? t("common.saving") : t("calendar.emails.save")}</Button>}
			</div>
		</div>
		<div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-6xl space-y-4">
				{message && <p role={error ? "alert" : "status"} className={error ? "text-sm text-red-700" : "text-sm text-green-700"}>{message}</p>}
				{loading ? <p className="text-sm text-neutral-500">{t("common.loading")}</p> : types.length === 0 ? error ? null : <div className="rounded-2xl border border-neutral-200 p-6"><p className="font-medium text-neutral-900">{t("calendar.emails.noTypes")}</p><Link href="/booking" className="mt-3 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">{t("calendar.menu.bookingTypes")}</Link></div> : <>
						<label className="block max-w-md space-y-1"><span className="text-sm font-medium text-neutral-700">{t("calendar.emails.bookingType")}</span><Select value={selectedId} onChange={(event) => selectType(event.target.value)} className="w-full bg-white"><option value="" disabled>{t("calendar.emails.selectType")}</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</Select></label>
					<div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.85fr)]">
						<section className="min-w-0 space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 md:p-5">
							<div className="flex flex-wrap gap-2" role="tablist" aria-label={t("calendar.emails.templates")}>
								{EMAIL_TYPES.map((type) => <button key={type} type="button" role="tab" aria-selected={activeType === type} onClick={() => setActiveType(type)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${activeType === type ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}>{label(type)}</button>)}
							</div>
							<label className="block space-y-1"><span className="text-sm font-medium text-neutral-700">{t("calendar.emails.subject")}</span><Input value={value.subject} maxLength={200} placeholder={fallback.subject} onChange={(event) => setMessageDraft({ ...value, subject: event.target.value })} /></label>
							{activeType === "reminder" && <ReminderSchedule notify={draft.notify} onChange={(notify) => setDraft((current) => ({ ...current, notify }))} />}
							{activeType === "followUp" && <FollowUpSchedule notify={draft.notify} onChange={(notify) => setDraft((current) => ({ ...current, notify }))} />}
							<label className="block space-y-1"><span className="text-sm font-medium text-neutral-700">{t("calendar.emails.body")}</span><Textarea ref={bodyRef} value={value.body} maxLength={5000} rows={12} placeholder={fallback.body} onChange={(event) => setMessageDraft({ ...value, body: event.target.value })} className="resize-y font-mono text-sm" /></label>
							<div><p className="mb-2 text-xs font-medium text-neutral-600">{t("calendar.emails.insertVariable")}</p><div className="flex flex-wrap gap-1.5">{placeholders.map((name) => <button key={name} type="button" onClick={() => insertPlaceholder(name)} className="rounded-md border border-neutral-200 px-2 py-1 font-mono text-xs text-neutral-700 hover:bg-neutral-50">{`{${name}}`}</button>)}</div></div>
						</section>
						<aside className="min-w-0 space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 md:p-5">
							<div><h3 className="text-sm font-semibold text-neutral-900">{t("calendar.emails.preview")}</h3><p className="text-xs text-neutral-500">{t("calendar.emails.previewHint")}</p></div>
							<div className="rounded-xl border border-neutral-200 bg-white p-4"><p className="break-words border-b border-neutral-100 pb-3 text-sm font-semibold text-neutral-900">{currentMessage.subject}</p><pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-6 text-neutral-700">{currentMessage.body}</pre></div>
							<p className="text-xs text-neutral-500">{t("calendar.emails.defaultsHint", { subject: fallback.subject })}</p>
						</aside>
					</div>
				</>}
			</div>
		</div>
	</div>;
}

function ReminderSchedule({ notify, onChange }: { notify: BookingNotify; onChange: (notify: BookingNotify) => void }) {
	const { t } = useLanguage();
	function toggle(minutes: number) {
		const reminders = notify.reminders.includes(minutes) ? notify.reminders.filter((value) => value !== minutes) : [...notify.reminders, minutes].sort((a, b) => b - a).slice(0, MAX_REMINDERS);
		onChange({ ...notify, reminders });
	}
	return <div className="space-y-2"><p className="text-sm font-medium text-neutral-700">{t("booking.notify.title")}</p><div className="flex flex-wrap gap-2">{REMINDER_OPTIONS.map((minutes) => <button key={minutes} type="button" aria-pressed={notify.reminders.includes(minutes)} disabled={!notify.reminders.includes(minutes) && notify.reminders.length >= MAX_REMINDERS} onClick={() => toggle(minutes)} className={`rounded-full px-3 py-1.5 text-xs font-medium ${notify.reminders.includes(minutes) ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-700"}`}>{t("booking.notify.before", { time: minutes % 1440 === 0 ? t("booking.rules.days", { count: minutes / 1440 }) : minutes % 60 === 0 ? t("booking.rules.hours", { count: minutes / 60 }) : t("booking.duration.min", { count: minutes }) })}</button>)}</div></div>;
}

function FollowUpSchedule({ notify, onChange }: { notify: BookingNotify; onChange: (notify: BookingNotify) => void }) {
	const { t } = useLanguage();
	return <label className="block space-y-1 text-sm font-medium text-neutral-700">{t("booking.notify.followUp")}<Select value={String(notify.followUpHours)} onChange={(event) => onChange({ ...notify, followUpHours: Number(event.target.value) })} className="w-full bg-white">{FOLLOW_UP_OPTIONS.map((hours) => <option key={hours} value={hours}>{hours ? t("booking.notify.after", { time: hours >= 24 ? t("booking.rules.days", { count: hours / 24 }) : t("booking.rules.hours", { count: hours }) }) : t("booking.notify.noFollowUp")}</option>)}</Select></label>;
}

