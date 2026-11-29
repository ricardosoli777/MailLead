"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { BookingProvider } from "@/lib/booking/provider-types";

type Setup = { configured: boolean; connected: boolean; admin?: { clientId?: string; tenant?: string; redirectUri: string } };
const RESULTS = ["ok", "denied", "expired", "permission", "provider_app", "reconnect", "unreachable", "unreadable_key"] as const;
const DOCS = { microsoft: "https://learn.microsoft.com/graph/outlook-calendar-online-meetings", zoom: "https://developers.zoom.us/docs/integrations/oauth/" };

export function ProviderCard({ provider, onChange }: { provider: BookingProvider; onChange: () => void }) {
	const { t } = useLanguage();
	const [setup, setSetup] = useState<Setup | null>(null);
	const [clientId, setClientId] = useState("");
	const [secret, setSecret] = useState("");
	const [tenant, setTenant] = useState("common");
	const [result, setResult] = useState("");
	const [busy, setBusy] = useState(false);
	const [version, setVersion] = useState(0);
	const [confirm, setConfirm] = useState("");
	const path = `/api/booking/providers/${provider}`;
	useEffect(() => {
		let active = true;
		void authFetch(path).then(async (response) => {
			if (!response.ok) throw new Error("load");
			const data = await response.json() as Setup;
			if (active) { setSetup(data); setTenant(data.admin?.tenant ?? "common"); if (version === 0) setResult(new URLSearchParams(window.location.search).get(provider) ?? ""); }
		}).catch(() => { if (active) setResult("unreachable"); });
		return () => { active = false; };
	}, [path, version, provider]);

	async function send(method: "PUT" | "DELETE" | "POST", app = false) {
		setBusy(true);
		try {
			const response = await authFetch(`${path}${app ? "?app=true" : ""}`, { method, headers: { "Content-Type": "application/json" }, body: method === "PUT" ? JSON.stringify({ clientId, clientSecret: secret, tenant }) : undefined });
			if (!response.ok) { const data = await response.json().catch(() => ({})) as { error?: string }; setResult(data.error ?? "unreachable"); return; }
			setSecret(""); setClientId(""); setConfirm(""); setResult("ok"); setVersion((value) => value + 1); onChange();
		} catch { setResult("unreachable"); } finally { setBusy(false); }
	}
	const known = RESULTS.find((value) => value === result);
	return <section className="space-y-3 rounded-2xl border border-neutral-200 p-4">
		<h2 className="font-semibold text-neutral-900">{provider === "microsoft" ? "Outlook e Microsoft Teams" : "Zoom"}</h2>
		<p className="text-sm text-neutral-600">{t(`calendar.provider.${provider}.intro`)}</p>
		{known && <p role="status" className={`rounded-xl px-4 py-3 text-sm ${known === "ok" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{t(`calendar.provider.result.${known}`)}</p>}
		{setup?.configured ? <div className="flex flex-wrap justify-end gap-2">
			{setup.connected && <>
				<Button type="button" variant="ghost" disabled={busy} onClick={() => void send("POST")}>{t("calendar.provider.test")}</Button>
				<Button type="button" variant="ghost" disabled={busy} onClick={() => { if (confirm === "connection") void send("DELETE"); else setConfirm("connection"); }}>{t(confirm === "connection" ? "calendar.external.confirmRemove" : "calendar.external.remove")}</Button>
			</>}
			<Button type="button" disabled={busy} onClick={() => {
				const query = new URLSearchParams({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
				window.location.assign(`${path}/connect?${query}`);
			}} className="bg-blue-600 text-white hover:bg-blue-500">{t(setup.connected ? "calendar.google.reconnect" : "calendar.provider.connect")}</Button>
		</div> : <p className="text-sm text-neutral-700">{t(setup?.admin ? "calendar.google.setupFirst" : "calendar.provider.askAdmin")}</p>}
		{setup?.admin && <details open={!setup.configured} className="rounded-xl bg-neutral-50 p-3">
			<summary className="cursor-pointer text-sm font-medium text-neutral-800">{t("calendar.provider.setup")}</summary>
			<p className="mt-3 text-sm text-neutral-700">{t(`calendar.provider.${provider}.guide`)}</p>
			<a href={provider === "microsoft" ? "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" : "https://marketplace.zoom.us/"} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline">{t("calendar.google.open")}</a>
			<p className="mt-2 text-sm text-neutral-700">{t("calendar.google.step.redirect")}</p>
			<code className="mt-1 block select-all break-all rounded-lg bg-white px-2 py-1 text-xs">{setup.admin.redirectUri}</code>
			<form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void send("PUT"); }}>
				{setup.admin.clientId && <p className="break-all text-xs text-neutral-500">{t("calendar.google.saved", { id: setup.admin.clientId })}</p>}
				{provider === "microsoft" && <label className="block text-sm font-medium text-neutral-700">{t("calendar.provider.tenant")}<Input required value={tenant} onChange={(event) => setTenant(event.target.value)} className="mt-1" /></label>}
				<label className="block text-sm font-medium text-neutral-700">Client ID<Input required autoComplete="off" value={clientId} onChange={(event) => setClientId(event.target.value)} className="mt-1" /></label>
				<label className="block text-sm font-medium text-neutral-700">Client secret<Input required type="password" autoComplete="new-password" value={secret} onChange={(event) => setSecret(event.target.value)} className="mt-1" /></label>
				<div className="flex flex-wrap justify-end gap-2">
					{setup.configured && <Button type="button" variant="ghost" disabled={busy} onClick={() => { if (confirm === "app") void send("DELETE", true); else setConfirm("app"); }}>{t(confirm === "app" ? "calendar.external.confirmRemove" : "calendar.provider.removeApp")}</Button>}
					<Button type="submit" disabled={busy || !clientId.trim() || !secret.trim()} className="bg-blue-600 text-white hover:bg-blue-500">{t("calendar.google.save")}</Button>
				</div>
			</form>
		</details>}
		<a href={DOCS[provider]} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline">{t("calendar.external.docs")}</a>
	</section>;
}
