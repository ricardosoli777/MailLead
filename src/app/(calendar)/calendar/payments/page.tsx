"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth/client";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Setup = { configured: boolean; live: boolean; webhookUrl: string };

export default function PaymentsPage() {
	const { t } = useLanguage();
	const [setup, setSetup] = useState<Setup | null>(null);
	const [key, setKey] = useState("");
	const [webhook, setWebhook] = useState("");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState("");
	const [forbidden, setForbidden] = useState(false);
	const [version, setVersion] = useState(0);
	const [removing, setRemoving] = useState(false);
	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/payments/stripe").then(async (response) => {
			if (response.status === 403) { if (active) setForbidden(true); return; }
			if (!response.ok) throw new Error("load");
			const data = await response.json() as Setup;
			if (active) setSetup(data);
		}).catch(() => { if (active) setResult("failed"); });
		return () => { active = false; };
	}, [version]);
	async function send(method: "PUT" | "POST" | "DELETE") {
		setBusy(true); setResult("");
		try {
			const response = await authFetch("/api/booking/payments/stripe", { method, headers: { "Content-Type": "application/json" }, body: method === "PUT" ? JSON.stringify({ secretKey: key, webhookSecret: webhook }) : undefined });
			if (!response.ok) { setResult("failed"); return; }
			setKey(""); setWebhook(""); setRemoving(false); setResult("ok"); setVersion((value) => value + 1);
		} catch { setResult("failed"); } finally { setBusy(false); }
	}
	return <div className="h-full overflow-y-auto p-5 max-md:p-3"><div className="mx-auto max-w-2xl space-y-4">
		<h1 className="text-xl font-semibold text-neutral-900">{t("payments.title")}</h1>
		{forbidden ? <p className="text-sm text-neutral-700">{t("payments.adminOnly")}</p> : <>
			<p className="text-sm text-neutral-600">{t("payments.intro")}</p>
			{result && <p role="status" className={`rounded-xl p-3 text-sm ${result === "ok" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{t(result === "ok" ? "payments.ok" : "payments.failed")}</p>}
			<section className="space-y-3 rounded-2xl border border-neutral-200 p-4">
				<h2 className="font-semibold text-neutral-900">Stripe</h2>
				{setup && <p className="text-sm text-neutral-700">{t(setup.configured ? setup.live ? "payments.live" : "payments.testMode" : "payments.notConfigured")}</p>}
				<ol className="list-decimal space-y-2 pl-5 text-sm text-neutral-700">
					<li>{t("payments.step.account")} <a href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{t("calendar.google.open")}</a></li>
					<li>{t("payments.step.key")}</li>
					<li>{t("payments.step.webhook")}{setup && <code className="mt-1 block select-all break-all rounded-lg bg-neutral-50 p-2 text-xs">{setup.webhookUrl}</code>}</li>
					<li>{t("payments.step.secret")}</li>
					<li>{t("payments.step.type")}</li>
				</ol>
				<form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void send("PUT"); }}>
					<label className="block text-sm font-medium text-neutral-700">{t("payments.secretKey")}<Input required type="password" autoComplete="new-password" value={key} onChange={(event) => setKey(event.target.value)} placeholder="sk_test_…" className="mt-1" /></label>
					<label className="block text-sm font-medium text-neutral-700">{t("payments.webhookSecret")}<Input required type="password" autoComplete="new-password" value={webhook} onChange={(event) => setWebhook(event.target.value)} placeholder="whsec_…" className="mt-1" /></label>
					<div className="flex flex-wrap justify-end gap-2">
						{setup?.configured && <><Button type="button" variant="ghost" disabled={busy} onClick={() => void send("POST")}>{t("calendar.provider.test")}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => { if (removing) void send("DELETE"); else setRemoving(true); }}>{t(removing ? "calendar.external.confirmRemove" : "calendar.external.remove")}</Button></>}
						<Button type="submit" disabled={busy || !key.trim() || !webhook.trim()} className="bg-blue-600 text-white hover:bg-blue-500">{t("calendar.google.save")}</Button>
					</div>
				</form>
				<p className="text-xs text-neutral-500">{t("payments.limits")}</p>
				<a href="https://docs.stripe.com/checkout/fulfillment" target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline">{t("calendar.external.docs")}</a>
			</section>
		</>}
	</div></div>;
}
