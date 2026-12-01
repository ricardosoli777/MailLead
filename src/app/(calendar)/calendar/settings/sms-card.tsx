"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import type { SmsConfig, SmsProvider } from "@/lib/booking/sms-types";
import type { TranslationKey } from "@/lib/i18n/types";
import { isSenderName, SMS_LEADS } from "@/lib/booking/sms-utils";

type Shown = SmsConfig & { hasSecret: boolean };

const PROBLEMS: Record<string, TranslationKey> = {
	from: "sms.badFrom",
	accountSid: "sms.badSid",
	secret: "sms.badSecret",
	dailyLimit: "sms.badLimit",
	countries: "sms.badCountries",
};

const labelClass = "block text-sm font-medium text-neutral-900";

export function SmsCard() {
	const { t } = useLanguage();
	const [form, setForm] = useState<Shown | null>(null);
	const [saved, setSaved] = useState<Shown | null>(null);
	const [countries, setCountries] = useState("");
	const [secret, setSecret] = useState("");
	const [to, setTo] = useState("");
	const [message, setMessage] = useState("");
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);

	const show = (value: Shown) => {
		setForm(value);
		setSaved(value);
		setCountries(value.countries.map((code) => `+${code}`).join(", "));
		setSecret("");
	};

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/sms")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const value = ((await response.json()) as { sms: Shown }).sms;
				if (active) show(value);
			})
			.catch(() => { if (active) { setFailed(true); setMessage(t("sms.failed")); } });
		return () => { active = false; };
	}, [t]);

	const change = (part: Partial<Shown>) => setForm((current) => current && { ...current, ...part });

	async function call(method: "PUT" | "POST", body: object, done: "sms.saved" | "sms.testSent" | "sms.registered") {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch("/api/booking/sms", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
			const data = (await response.json()) as { sms?: Shown; error?: string; field?: string };
			setFailed(!response.ok);
			// The provider's own reason is the useful one when a test is refused.
			setMessage(response.ok ? t(done) : method === "PUT" ? t(PROBLEMS[data.field ?? ""] ?? "sms.invalid") : data.error ?? t("sms.failed"));
			if (data.sms) show(data.sms);
		} catch {
			setFailed(true);
			setMessage(t("sms.failed"));
		} finally {
			setBusy(false);
		}
	}

	const save = () => call("PUT", { ...form, countries: countries.split(/[,; ]+/).filter(Boolean), secret }, "sms.saved");
	const active = !!form && form.provider !== "off";
	// The server registers what is saved, so the button waits until the name on screen is the saved one.
	const canRegister = saved?.provider === "zernio" && saved.hasSecret && form?.provider === "zernio" && form.from === saved.from && !secret && isSenderName(saved.from);

	return (
		<form onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-3 rounded-2xl border border-neutral-200 p-4">
			<h2 className="text-sm font-semibold text-neutral-900">{t("sms.title")}</h2>
			<p className="text-xs text-neutral-500">{t("sms.hint")}</p>
			<label className={labelClass}>{t("sms.provider")}
				<Select value={form?.provider ?? "off"} disabled={!form} containerClassName="mt-1 flex w-full" className="w-full" onChange={(event) => change({ provider: event.target.value as SmsProvider, hasSecret: false })}>
					<option value="off">{t("sms.off")}</option>
					<option value="twilio">Twilio</option>
					<option value="zernio">Zernio</option>
				</Select>
			</label>
			{active && <>
				{form.provider === "twilio" && <label className={labelClass}>Account SID<Input value={form.accountSid} maxLength={40} autoComplete="off" onChange={(event) => change({ accountSid: event.target.value })} className="mt-1" /></label>}
				<label className={labelClass}>{form.provider === "twilio" ? "Auth Token" : "API key"}
					<Input type="password" value={secret} maxLength={200} autoComplete="new-password" placeholder={form.hasSecret ? t("sms.secretKept") : ""} onChange={(event) => setSecret(event.target.value)} className="mt-1" />
				</label>
				<label className={labelClass}>{t("sms.from")}<Input value={form.from} maxLength={40} onChange={(event) => change({ from: event.target.value })} className="mt-1" /></label>
				{form.provider === "zernio" && <div className="space-y-2">
					<p className="text-xs text-neutral-500">{t("sms.registerHint")}</p>
					<Button type="button" variant="outline" disabled={busy || !canRegister} onClick={() => void call("POST", { register: true }, "sms.registered")}>{t("sms.register")}</Button>
				</div>}
				<label className={labelClass}>{t("sms.lead")}
					<Select value={String(form.leadMinutes)} containerClassName="mt-1 flex w-full" className="w-full" onChange={(event) => change({ leadMinutes: Number(event.target.value) })}>
						{SMS_LEADS.map((minutes) => <option key={minutes} value={minutes}>{t("sms.hoursBefore", { count: minutes / 60 })}</option>)}
					</Select>
				</label>
				<label className={labelClass}>{t("sms.dailyLimit")}<Input type="number" min={1} max={500} value={form.dailyLimit} onChange={(event) => change({ dailyLimit: Number(event.target.value) })} className="mt-1 w-32" /></label>
				<label className={labelClass}>{t("sms.countries")}<Input value={countries} maxLength={120} placeholder="+55" onChange={(event) => setCountries(event.target.value)} className="mt-1" /></label>
			</>}
			<Button type="submit" disabled={busy || !form}>{t("common.save")}</Button>
			{active && form.hasSecret && (
				<div className="space-y-2 border-t border-neutral-200 pt-3">
					<label className={labelClass}>{t("sms.testNumber")}<Input type="tel" value={to} maxLength={30} placeholder="+55 11 99999-9999" onChange={(event) => setTo(event.target.value)} className="mt-1" /></label>
					<Button type="button" variant="outline" disabled={busy || !to.trim()} onClick={() => { if (window.confirm(t("sms.testConfirm"))) void call("POST", { to }, "sms.testSent"); }}>{t("sms.test")}</Button>
				</div>
			)}
			{message && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-red-600" : "text-sm text-green-700"}>{message}</p>}
		</form>
	);
}
