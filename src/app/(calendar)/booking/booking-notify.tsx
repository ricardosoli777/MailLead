"use client";

// Reminders before a meeting and the thank-you after it, per booking type.
import clsx from "clsx";
import { useLanguage } from "@/components/language-provider";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { defaultFollowUp, FOLLOW_UP_BODY_MAX, FOLLOW_UP_OPTIONS, FOLLOW_UP_PLACEHOLDERS, FOLLOW_UP_SUBJECT_MAX, MAX_REMINDERS, REMINDER_OPTIONS } from "@/lib/booking/notify-utils";
import type { BookingNotifyCardProps } from "./booking-notify-types";

export function BookingNotifyCard({ notify, onChange }: BookingNotifyCardProps) {
	const { t, locale } = useLanguage();
	const builtIn = defaultFollowUp(locale);
	const span = (minutes: number) => (minutes % 1440 === 0 ? t("booking.rules.days", { count: minutes / 1440 }) : minutes % 60 === 0 ? t("booking.rules.hours", { count: minutes / 60 }) : t("booking.duration.min", { count: minutes }));

	function toggle(minutes: number) {
		const on = notify.reminders.includes(minutes);
		const reminders = on ? notify.reminders.filter((value) => value !== minutes) : [...notify.reminders, minutes].sort((a, b) => b - a);
		onChange({ ...notify, reminders });
	}

	return (
		<div className="space-y-4 rounded-2xl border border-neutral-200 p-4">
			<p className="text-sm font-semibold text-neutral-900">{t("booking.notify.title")}</p>
			<p className="text-xs text-neutral-500">{t("booking.notify.hint", { count: MAX_REMINDERS })}</p>
			<div className="flex flex-wrap gap-2">
				{REMINDER_OPTIONS.map((minutes) => {
					const on = notify.reminders.includes(minutes);
					return <button key={minutes} type="button" aria-pressed={on} disabled={!on && notify.reminders.length >= MAX_REMINDERS} onClick={() => toggle(minutes)}
						className={clsx("rounded-full px-3 py-1.5 text-xs font-medium disabled:opacity-40", on ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200")}>{t("booking.notify.before", { time: span(minutes) })}</button>;
				})}
			</div>
			<label className="block text-sm font-medium text-neutral-700">
				{t("booking.notify.followUp")}
				<Select value={String(notify.followUpHours)} onChange={(event) => onChange({ ...notify, followUpHours: Number(event.target.value) })} containerClassName="mt-1 flex w-full" className="w-full">
					{FOLLOW_UP_OPTIONS.map((hours) => <option key={hours} value={hours}>{hours ? t("booking.notify.after", { time: span(hours * 60) }) : t("booking.notify.noFollowUp")}</option>)}
				</Select>
			</label>
			{notify.followUpHours > 0 && <>
				<label className="block text-sm font-medium text-neutral-700">{t("booking.editor.confirmationSubject")}<Input value={notify.followUpSubject} onChange={(event) => onChange({ ...notify, followUpSubject: event.target.value })} placeholder={builtIn.subject} maxLength={FOLLOW_UP_SUBJECT_MAX} className="mt-2" /></label>
				<label className="block text-sm font-medium text-neutral-700">{t("booking.editor.confirmationBody")}<Textarea value={notify.followUpBody} onChange={(event) => onChange({ ...notify, followUpBody: event.target.value })} placeholder={builtIn.body} maxLength={FOLLOW_UP_BODY_MAX} rows={6} className="mt-2 resize-y" /></label>
				<p className="text-xs text-neutral-500">{t("booking.editor.confirmationPlaceholders")} {FOLLOW_UP_PLACEHOLDERS.map((name) => `{${name}}`).join(" ")}</p>
			</>}
		</div>
	);
}
