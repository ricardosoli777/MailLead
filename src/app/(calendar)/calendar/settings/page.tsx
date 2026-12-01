"use client";

// One place to find every calendar setting, saying which ones reach everything and which belong to a type.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { TimeOffCard } from "../../booking/booking-rules";
import { TrackingCard } from "./tracking-card";
import { SmsCard } from "./sms-card";

const cardClass = "space-y-3 rounded-2xl border border-neutral-200 p-4";
const LINKS: { href: string; title: TranslationKey; hint: TranslationKey; global: boolean }[] = [
	{ href: "/settings/account", title: "calendar.settings.account", hint: "calendar.settings.accountHint", global: true },
	{ href: "/calendar/bookings", title: "calendar.settings.blocks", hint: "calendar.settings.blocksHint", global: true },
	{ href: "/calendar/connections", title: "calendar.menu.connections", hint: "calendar.settings.connectionsHint", global: true },
	{ href: "/calendar/page-editor", title: "calendar.menu.pageEditor", hint: "calendar.settings.pageHint", global: true },
	{ href: "/booking", title: "calendar.menu.bookingTypes", hint: "calendar.settings.typesHint", global: false },
	{ href: "/calendar/forms", title: "calendar.menu.forms", hint: "calendar.settings.formsHint", global: false },
];

export default function CalendarSettingsPage() {
	const { t } = useLanguage();
	const [saved, setSaved] = useState("");
	const [username, setUsername] = useState("");
	const [message, setMessage] = useState("");
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const value = ((await response.json()) as { username?: string | null }).username ?? "";
				if (active) { setSaved(value); setUsername(value); }
			})
			.catch(() => { if (active) { setFailed(true); setMessage(t("calendar.settings.failed")); } });
		return () => { active = false; };
	}, [t]);

	async function save() {
		// Links already shared stop working, so changing an address is confirmed.
		if (saved && !window.confirm(t("calendar.settings.addressConfirm", { old: saved }))) return;
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch("/api/booking/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }) });
			if (!response.ok) {
				setFailed(true);
				setMessage(t(response.status === 409 ? "calendar.settings.taken" : response.status === 400 ? "calendar.settings.invalid" : response.status === 403 ? "calendar.settings.adminOnly" : "calendar.settings.failed"));
				return;
			}
			const value = ((await response.json()) as { username: string }).username;
			setSaved(value);
			setUsername(value);
			setFailed(false);
			setMessage(t("calendar.settings.saved"));
		} catch {
			setFailed(true);
			setMessage(t("calendar.settings.failed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-3xl space-y-4">
				<form onSubmit={(event) => { event.preventDefault(); void save(); }} className={cardClass}>
					<label htmlFor="booking-address" className="block text-sm font-semibold text-neutral-900">{t("calendar.settings.address")}</label>
					<p className="text-xs text-neutral-500">{t("calendar.settings.addressHint")}</p>
					<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
						<div className="flex min-w-0 flex-1 items-center gap-2">
							<span className="text-sm text-neutral-500">/c/</span>
							<Input id="booking-address" value={username} maxLength={64} onChange={(event) => setUsername(event.target.value.toLowerCase())} className="min-w-0 flex-1" />
						</div>
						<Button type="submit" className="w-full sm:w-auto" disabled={busy || !username.trim() || username === saved}>{t("calendar.settings.save")}</Button>
					</div>
					{message && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-red-600" : "text-sm text-green-700"}>{message}</p>}
				</form>
				<TimeOffCard />
				<TrackingCard />
				<SmsCard />
				<ul className="space-y-2">
					{LINKS.map((link) => (
						<li key={link.href}>
							<Link href={link.href} className="block rounded-2xl border border-neutral-200 p-4 hover:bg-neutral-50">
								<span className="flex flex-wrap items-center justify-between gap-2">
									<span className="text-sm font-semibold text-neutral-900">{t(link.title)}</span>
									<span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">{t(link.global ? "calendar.settings.global" : "calendar.settings.perType")}</span>
								</span>
								<span className="mt-1 block text-xs text-neutral-500">{t(link.hint)}</span>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</div>
	);
}
