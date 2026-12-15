"use client";

// Google Calendar and Meet: the installation's OAuth client (primary administrator) and each person's connection.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { GoogleCalendars } from "./google-calendars";

type Setup = { configured: boolean; admin?: { clientId: string | null; redirectUri: string } };

const RESULTS = ["ok", "review", "denied", "expired", "permission", "google_app", "reconnect", "unreachable", "unreadable_key"] as const;

const GUIDE = [
	{ step: "project", href: "https://console.cloud.google.com/projectcreate" },
	{ step: "api", href: "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" },
	{ step: "consent", href: "https://console.cloud.google.com/auth/overview" },
	{ step: "publish", href: "https://console.cloud.google.com/auth/audience" },
	{ step: "client", href: "https://console.cloud.google.com/auth/clients" },
] as const;

export function GoogleCard({ connected }: { connected: boolean }) {
	const { t } = useLanguage();
	const [setup, setSetup] = useState<Setup | null>(null);
	const [clientId, setClientId] = useState("");
	const [secret, setSecret] = useState("");
	const [result, setResult] = useState("");
	const [failed, setFailed] = useState(false);
	const [removing, setRemoving] = useState(false);
	const [version, setVersion] = useState(0);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/google").then(async (response) => {
			if (!response.ok) return;
			const data = (await response.json()) as Setup;
			if (!active) return;
			setSetup(data);
			// What Google's way back left in the address.
			setResult(new URLSearchParams(window.location.search).get("google") ?? "");
		}).catch(() => undefined);
		return () => { active = false; };
	}, [version]);

	async function send(method: "PUT" | "DELETE") {
		setFailed(false);
		const response = await authFetch("/api/booking/google", { method, headers: { "Content-Type": "application/json" }, body: method === "PUT" ? JSON.stringify({ clientId, clientSecret: secret }) : undefined }).catch(() => null);
		if (!response?.ok) { setFailed(true); return; }
		setClientId("");
		setSecret("");
		setRemoving(false);
		setVersion((value) => value + 1);
	}

	if (!setup) return null;
	const known = RESULTS.find((value) => value === result);

	return (
		<section className="space-y-3 rounded-2xl border border-neutral-200 p-4">
			<h2 className="font-semibold text-neutral-900">{t("calendar.google.title")}</h2>
			<p className="text-sm text-neutral-600">{t("calendar.google.intro")}</p>
			{known && <p role="status" className={known === "ok" ? "rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800" : known === "review" ? "rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" : "rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"}>{t(`calendar.google.result.${known}`)}</p>}
			{setup.configured
				? (
					<div className="flex justify-end">
						<Button type="button" onClick={() => {
							// OAuth leaves the app. A GET form redirect can be blocked by form-action 'self'.
							const query = new URLSearchParams({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
							window.location.assign(`/api/booking/google/connect?${query}`);
						}} className="bg-blue-600 text-white hover:bg-blue-500">{t(connected ? "calendar.google.reconnect" : "calendar.google.connect")}</Button>
					</div>
				)
				: <p className="text-sm text-neutral-700">{t(setup.admin ? "calendar.google.setupFirst" : "calendar.google.askAdmin")}</p>}

			{connected && <GoogleCalendars />}
			{setup.admin && (
				<details open={!setup.configured} className="rounded-xl bg-neutral-50 p-3">
					<summary className="cursor-pointer text-sm font-medium text-neutral-800">{t("calendar.google.setup")}</summary>
					<ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-neutral-700">
						{GUIDE.map(({ step, href }) => (
							<li key={step}>{t(`calendar.google.step.${step}`)} <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{t("calendar.google.open")}</a></li>
						))}
						<li>{t("calendar.google.step.redirect")}<code className="mt-1 block select-all break-all rounded-lg bg-white px-2 py-1 text-xs">{setup.admin.redirectUri}</code></li>
						<li>{t("calendar.google.step.paste")}</li>
					</ol>
					<form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void send("PUT"); }}>
						{setup.admin.clientId && <p className="break-all text-xs text-neutral-500">{t("calendar.google.saved", { id: setup.admin.clientId })}</p>}
						<label className="block text-sm font-medium text-neutral-700">Client ID<Input autoComplete="off" required value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder="….apps.googleusercontent.com" className="mt-1" /></label>
						<label className="block text-sm font-medium text-neutral-700">Client secret<Input type="password" autoComplete="off" required value={secret} onChange={(event) => setSecret(event.target.value)} className="mt-1" /></label>
						{failed && <p role="alert" className="text-sm text-red-700">{t("calendar.google.bad")}</p>}
						<div className="flex flex-wrap justify-end gap-2">
							{setup.configured && (removing
								? <Button type="button" className="bg-red-600 text-white hover:bg-red-500" onClick={() => void send("DELETE")}>{t("calendar.external.confirmRemove")}</Button>
								: <Button type="button" variant="ghost" onClick={() => setRemoving(true)}>{t("calendar.external.remove")}</Button>)}
							<Button type="submit" disabled={!clientId.trim() || !secret.trim()} className="bg-blue-600 text-white hover:bg-blue-500">{t("calendar.google.save")}</Button>
						</div>
					</form>
				</details>
			)}
		</section>
	);
}
