"use client";

// Where the owner hears about a new sign-up.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PushNotificationSettings } from "@/components/settings/push-notification-settings";
import type { LeadAlertSettings } from "@/lib/marketing/lead-alert-types";
import { marketingRequest } from "./marketing-request";

const ENDPOINT = "/api/marketing/lead-alert";

export function LeadAlertPanel() {
	const [settings, setSettings] = useState<LeadAlertSettings | null>(null);
	const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		marketingRequest<{ settings: LeadAlertSettings }>(ENDPOINT)
			.then((data) => setSettings(data.settings))
			.catch((error: Error) => setMessage({ error: true, text: error.message }));
	}, []);

	async function save(test: boolean) {
		setBusy(true);
		setMessage(null);
		try {
			const data = await marketingRequest<{ settings: LeadAlertSettings }>(ENDPOINT, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
			setSettings(data.settings);
			if (test) await marketingRequest(ENDPOINT, { method: "POST" });
			setMessage({ error: false, text: test ? "Salvo e aviso de teste enviado. Confira o celular." : "Salvo." });
		} catch (error) {
			setMessage({ error: true, text: (error as Error).message });
		} finally {
			setBusy(false);
		}
	}

	return (
		<section className="space-y-3 rounded-3xl bg-white p-6">
			<h2 className="text-base font-semibold">Aviso de novo cadastro</h2>
			<p className="text-sm text-neutral-500">Você é avisado a cada agendamento, formulário preenchido e contato novo por webhook ou API, até 50 avisos por dia. Contatos que você mesmo adiciona ou importa não geram aviso.</p>
			{settings && (
				<form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(false); }}>
					<label className="flex items-start gap-2 text-sm">
						<input type="checkbox" className="mt-1" checked={settings.push} onChange={(event) => setSettings({ ...settings, push: event.target.checked })} />
						<span>Notificação no celular ou computador. Ative abaixo em cada aparelho que vai receber.</span>
					</label>
					<label className="flex items-start gap-2 text-sm">
						<input type="checkbox" className="mt-1" checked={settings.whatsapp} onChange={(event) => setSettings({ ...settings, whatsapp: event.target.checked })} />
						<span>Mensagem no WhatsApp, enviada pela conexão abaixo. Prefira um número diferente do conectado.</span>
					</label>
					<label className="block space-y-1">
						<span className="block text-xs font-medium text-neutral-600">Número que recebe o aviso, com DDD</span>
						<Input type="tel" value={settings.phone} placeholder="11 99999-9999" onChange={(event) => setSettings({ ...settings, phone: event.target.value })} />
					</label>
					{message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-red-700" : "text-sm text-green-700"}>{message.text}</p>}
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={busy}>Salvar</Button>
						<Button type="button" variant="outline" disabled={busy} onClick={() => void save(true)}>Salvar e testar</Button>
					</div>
				</form>
			)}
			{!settings && message && <p role="alert" className="text-sm text-red-700">{message.text}</p>}
			<div className="border-t border-neutral-200 pt-3"><PushNotificationSettings /></div>
		</section>
	);
}
