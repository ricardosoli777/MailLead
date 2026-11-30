"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { BookingTracking } from "@/lib/booking/tracking-types";

export function TrackingCard() {
	const { t } = useLanguage();
	const [form, setForm] = useState<BookingTracking | null>(null);
	const [message, setMessage] = useState("");
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/tracking")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const value = ((await response.json()) as { tracking: BookingTracking }).tracking;
				if (active) setForm(value);
			})
			.catch(() => { if (active) { setFailed(true); setMessage(t("tracking.failed")); } });
		return () => { active = false; };
	}, [t]);

	async function save() {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch("/api/booking/tracking", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
			setFailed(!response.ok);
			setMessage(t(response.ok ? "tracking.saved" : response.status === 400 ? "tracking.invalid" : "tracking.failed"));
			if (response.ok) setForm(((await response.json()) as { tracking: BookingTracking }).tracking);
		} catch {
			setFailed(true);
			setMessage(t("tracking.failed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-3 rounded-2xl border border-neutral-200 p-4">
			<h2 className="text-sm font-semibold text-neutral-900">{t("tracking.title")}</h2>
			<p className="text-xs text-neutral-500">{t("tracking.hint")}</p>
			<label className="block text-sm font-medium text-neutral-900">Google Analytics (ID)
				<Input value={form?.ga4 ?? ""} disabled={!form} maxLength={20} placeholder="G-XXXXXXXXXX" onChange={(event) => setForm((current) => current && { ...current, ga4: event.target.value })} className="mt-1" />
			</label>
			<label className="block text-sm font-medium text-neutral-900">Meta Pixel (ID)
				<Input value={form?.metaPixel ?? ""} disabled={!form} maxLength={20} inputMode="numeric" placeholder="1234567890123456" onChange={(event) => setForm((current) => current && { ...current, metaPixel: event.target.value })} className="mt-1" />
			</label>
			<Button type="submit" disabled={busy || !form}>{t("calendar.settings.save")}</Button>
			{message && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-red-600" : "text-sm text-green-700"}>{message}</p>}
		</form>
	);
}
