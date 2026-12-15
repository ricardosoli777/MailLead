"use client";

// External calendars by their secret ICS link: what is busy there is not offered for booking.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { ExternalCalendarView } from "@/lib/booking/external-types";
import { formatUserDate } from "@/lib/time/utils";
import { GoogleCard } from "./google-card";
import { ProviderCard } from "./provider-card";

const HELP = [
	{ id: "google", name: "Google Agenda", href: "https://support.google.com/calendar/answer/37648" },
	{ id: "outlook", name: "Outlook", href: "https://support.microsoft.com/office/7ecef8ae-139c-40d9-bae2-a23977ee58d5" },
	{ id: "apple", name: "Apple (iCloud)", href: "https://support.apple.com/guide/icloud/mm6b1a9479/icloud" },
] as const;

const ERRORS = ["bad_url", "unreachable", "not_calendar", "too_big", "unreadable_key", "limit", "google_app", "reconnect", "permission", "calendar_unavailable", "review"] as const;

export default function ConnectionsPage() {
	const { t } = useLanguage();
	const [items, setItems] = useState<ExternalCalendarView[] | null>(null);
	const [url, setUrl] = useState("");
	const [kind, setKind] = useState("ics");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [name, setName] = useState("");
	const [onError, setOnError] = useState("keep");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [removing, setRemoving] = useState("");
	const [version, setVersion] = useState(0);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/external")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const data = (await response.json()) as { calendars: ExternalCalendarView[] };
				if (active) setItems(data.calendars);
			})
			.catch(() => { if (active) setMessage(t("calendar.external.failed")); });
		return () => { active = false; };
	}, [version, t]);

	const errorText = (code: string) => {
		const known = ERRORS.find((value) => value === code);
		return known ? t(`calendar.external.error.${known}`) : t("calendar.external.failed");
	};

	async function call(path: string, method: string, body?: object) {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
			if (!response.ok) {
				setMessage(errorText(((await response.json().catch(() => ({}))) as { error?: string }).error ?? ""));
				return false;
			}
			setVersion((value) => value + 1);
			return true;
		} catch {
			setMessage(t("calendar.external.failed"));
			return false;
		} finally {
			setBusy(false);
		}
	}

	async function add() {
		const done = await call("/api/booking/external", "POST", { url, name, onError, kind, ...(kind === "caldav" ? { username, password } : {}), zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
		if (done) { setUrl(""); setName(""); setUsername(""); setPassword(""); }
	}

	const policy = (value: string, change: (value: string) => void) => (
		<Select aria-label={t("calendar.external.onError")} value={value} disabled={busy} onChange={(event) => change(event.target.value)} className="w-full">
			<option value="keep">{t("calendar.external.keep")}</option>
			<option value="pause">{t("calendar.external.pause")}</option>
		</Select>
	);

	return (
		<div className="h-full overflow-y-auto p-5 max-md:p-3">
			<div className="mx-auto max-w-2xl space-y-5">
				<p className="text-sm text-neutral-600">{t("calendar.provider.intro")}</p>
				{message && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{message}</p>}

				<GoogleCard connected={items?.some((item) => item.kind === "google") ?? false} />
				<ProviderCard provider="microsoft" onChange={() => setVersion((value) => value + 1)} />
				<ProviderCard provider="zoom" onChange={() => setVersion((value) => value + 1)} />

				{items?.map((item) => (
					<section key={item.id} className="space-y-2 rounded-2xl border border-neutral-200 p-4">
						<div className="flex flex-wrap items-baseline gap-x-2">
							<h2 className="min-w-0 break-words font-semibold text-neutral-900">{item.name}</h2>
							<span className="min-w-0 break-all text-xs text-neutral-500">{item.host}</span>
						</div>
						{item.error
							? <p className="text-sm text-red-700">{errorText(item.error)} {item.okAt > 0 && t("calendar.external.lastRead", { when: formatUserDate(new Date(item.okAt).toISOString(), { dateStyle: "short", timeStyle: "short" }) })}</p>
							: <p className="text-sm text-neutral-600">{t("calendar.external.read", { count: item.events, when: formatUserDate(new Date(item.okAt).toISOString(), { dateStyle: "short", timeStyle: "short" }) })}</p>}
						{item.unusual > 0 && <p className="text-xs text-amber-700">{t("calendar.external.unusual", { count: item.unusual })}</p>}
						<label className="block text-sm font-medium text-neutral-700">{t("calendar.external.onError")}<span className="mt-1 block">{policy(item.onError, (value) => void call(`/api/booking/external?id=${item.id}`, "PATCH", { onError: value }))}</span></label>
						<div className="flex flex-wrap justify-end gap-2">
							<Button type="button" variant="ghost" disabled={busy} onClick={() => void call(`/api/booking/external?id=${item.id}`, "PATCH", { refresh: true })}>{t("calendar.external.refresh")}</Button>
							{removing === item.id
								? <Button type="button" disabled={busy} className="bg-red-600 text-white hover:bg-red-500" onClick={() => void call(`/api/booking/external?id=${item.id}`, "DELETE").then(() => setRemoving(""))}>{t("calendar.external.confirmRemove")}</Button>
								: <Button type="button" variant="ghost" disabled={busy} onClick={() => setRemoving(item.id)}>{t("calendar.external.remove")}</Button>}
						</div>
					</section>
				))}

				<form className="space-y-3 rounded-2xl border border-neutral-200 p-4" onSubmit={(event) => { event.preventDefault(); void add(); }}>
					<h2 className="font-semibold text-neutral-900">{t("calendar.external.add")}</h2>
					<label className="block text-sm font-medium text-neutral-700">{t("calendar.caldav.method")}<Select value={kind} disabled={busy} onChange={(event) => { setKind(event.target.value); setUrl(""); setPassword(""); }} className="mt-1 w-full"><option value="ics">{t("calendar.caldav.ics")}</option><option value="caldav">CalDAV</option></Select></label>
					<label className="block text-sm font-medium text-neutral-700">{t(kind === "caldav" ? "calendar.caldav.url" : "calendar.external.link")}<Input type="password" autoComplete="off" required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" className="mt-1" /></label>
					{kind === "caldav" && <>
						<p className="text-sm text-neutral-600">{t("calendar.caldav.guide")}</p>
						<a href="https://support.apple.com/102654" target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline">{t("calendar.caldav.apple")}</a>
						<label className="block text-sm font-medium text-neutral-700">{t("calendar.caldav.username")}<Input autoComplete="off" required maxLength={320} value={username} onChange={(event) => setUsername(event.target.value)} className="mt-1" /></label>
						<label className="block text-sm font-medium text-neutral-700">{t("calendar.caldav.password")}<Input type="password" autoComplete="new-password" required maxLength={1000} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1" /></label>
					</>}
					<label className="block text-sm font-medium text-neutral-700">{t("calendar.external.name")}<Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="mt-1" /></label>
					<label className="block text-sm font-medium text-neutral-700">{t("calendar.external.onError")}<span className="mt-1 block">{policy(onError, setOnError)}</span></label>
					<div className="flex justify-end"><Button type="submit" disabled={busy || !url.trim()} className="bg-blue-600 text-white hover:bg-blue-500">{busy ? t("calendar.external.testing") : t("calendar.external.connect")}</Button></div>
				</form>

				<section className="space-y-3 rounded-2xl bg-neutral-50 p-4">
					<h2 className="font-semibold text-neutral-900">{t("calendar.external.where")}</h2>
					{HELP.map((provider) => (
						<div key={provider.id} className="text-sm text-neutral-700">
							<p className="font-medium">{provider.name}</p>
							<p>{t(`calendar.external.help.${provider.id}`)}</p>
							<a href={provider.href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{t("calendar.external.docs")}</a>
						</div>
					))}
					<p className="text-xs text-neutral-500">{t("calendar.external.delay")}</p>
				</section>
			</div>
		</div>
	);
}
