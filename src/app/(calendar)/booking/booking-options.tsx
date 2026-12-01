"use client";

// Other lengths and places the guest may pick, seats per time, and whether they may bring guests.
import { useState } from "react";
import clsx from "clsx";
import { useLanguage } from "@/components/language-provider";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { EXTRA_DURATIONS, MAX_LOCATIONS, SEAT_OPTIONS } from "@/lib/booking/options-utils";
import type { BookingOptionsCardProps } from "./booking-options-types";

export function BookingOptionsCard({ options, durationMinutes, onChange, canCharge }: BookingOptionsCardProps) {
	const { t } = useLanguage();
	// The box keeps what is being typed; only the filled lines are saved.
	const [places, setPlaces] = useState(() => options.locations.join("\n"));

	function toggle(minutes: number) {
		const durations = options.durations.includes(minutes) ? options.durations.filter((value) => value !== minutes) : [...options.durations, minutes].sort((a, b) => a - b);
		onChange({ ...options, durations });
	}

	return (
		<div className="space-y-4 rounded-2xl border border-neutral-200 p-4">
			<p className="text-sm font-semibold text-neutral-900">{t("booking.options.title")}</p>
			<div>
				<p className="text-sm font-medium text-neutral-700">{t("booking.options.durations")}</p>
				<div className="mt-2 flex flex-wrap gap-2">
					{EXTRA_DURATIONS.filter((minutes) => minutes !== durationMinutes).map((minutes) => {
						const on = options.durations.includes(minutes);
						return <button key={minutes} type="button" aria-pressed={on} onClick={() => toggle(minutes)} className={clsx("rounded-full px-3 py-1.5 text-xs font-medium", on ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200")}>{t("booking.duration.min", { count: minutes })}</button>;
					})}
				</div>
			</div>
			<label className="block text-sm font-medium text-neutral-700">
				{t("booking.options.locations", { count: MAX_LOCATIONS })}
				<Textarea value={places} rows={3} onChange={(event) => { setPlaces(event.target.value); onChange({ ...options, locations: event.target.value.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, MAX_LOCATIONS) }); }} className="mt-2 resize-y" />
			</label>
			<label className="block text-sm font-medium text-neutral-700">
				{t("booking.options.seats")}
				<Select value={String(options.seats)} disabled={options.rotate} onChange={(event) => onChange({ ...options, seats: Number(event.target.value) })} containerClassName="mt-1 flex w-full" className="w-full">
					{SEAT_OPTIONS.map((value) => <option key={value} value={value}>{value === 1 ? t("booking.options.oneSeat") : t("booking.options.seatCount", { count: value })}</option>)}
				</Select>
			</label>
			<label className="flex cursor-pointer items-center gap-3 text-sm text-neutral-700"><input type="checkbox" checked={options.guests} onChange={(event) => onChange({ ...options, guests: event.target.checked })} className="h-4 w-4 shrink-0 accent-blue-600" />{t("booking.options.guests")}</label>
			<label className="block text-sm font-medium text-neutral-700">{t("booking.options.video")}<Select value={options.meet ? "meet" : options.video ?? "none"} disabled={options.seats > 1} onChange={(event) => onChange({ ...options, meet: event.target.value === "meet", video: event.target.value === "teams" || event.target.value === "zoom" ? event.target.value : undefined })} className="mt-1 w-full"><option value="none">{t("booking.options.videoNone")}</option><option value="meet">Google Meet</option><option value="teams">Microsoft Teams</option><option value="zoom">Zoom</option></Select><span className="mt-1 block text-xs font-normal text-neutral-500">{t("booking.options.videoHint")}</span></label>
			{canCharge && <div className="space-y-3 border-t border-neutral-200 pt-4">
				<label className="flex items-center gap-3 text-sm font-medium text-neutral-700"><input type="checkbox" checked={!!options.payment} onChange={(event) => onChange({ ...options, payment: event.target.checked ? { provider: "stripe", currency: "brl", amount: 0 } : undefined })} className="h-4 w-4 accent-blue-600" />{t("payments.charge")}</label>
				{options.payment && <>
					<label className="block text-sm text-neutral-700">{t("payments.amount")}<Input type="number" min="1" max="1000000" step="0.01" value={options.payment.amount / 100 || ""} onChange={(event) => onChange({ ...options, payment: { ...options.payment!, amount: Math.round(Number(event.target.value) * 100) } })} className="mt-1" /></label>
					<Select aria-label={t("payments.currency")} value={options.payment.currency} onChange={(event) => onChange({ ...options, payment: { ...options.payment!, currency: event.target.value as "brl" | "usd" | "eur" } })}><option value="brl">BRL (R$)</option><option value="usd">USD ($)</option><option value="eur">EUR (€)</option></Select>
					<p className="text-xs text-neutral-500">{t("payments.typeHint")}</p>
					<Link href="/calendar/payments" className="text-sm text-blue-700 underline">{t("payments.setup")}</Link>
				</>}
			</div>}
		</div>
	);
}
