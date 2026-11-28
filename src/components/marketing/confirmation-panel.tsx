"use client";

// The e-mail that asks for the second confirmation, used by capture forms and meeting bookings.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ConfirmationText } from "@/lib/marketing/confirmation-types";
import { CONFIRMATION_IGNORE, CONFIRMATION_LIMITS, DEFAULT_CONFIRMATION_TEXT, confirmationMessage, readConfirmationInput } from "@/lib/marketing/confirmation-utils";
import { marketingRequest } from "./marketing-request";

export function ConfirmationPanel() {
	const [draft, setDraft] = useState<ConfirmationText>(DEFAULT_CONFIRMATION_TEXT);
	const [sender, setSender] = useState("");
	const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
	const [busy, setBusy] = useState(true);

	useEffect(() => {
		void marketingRequest<{ confirmation: ConfirmationText; sender: string }>("/api/marketing/confirmation")
			.then((data) => { setDraft(data.confirmation); setSender(data.sender); })
			.catch((error: Error) => setStatus({ error: true, text: error.message }))
			.finally(() => setBusy(false));
	}, []);

	async function save() {
		setBusy(true);
		setStatus(null);
		try {
			const data = await marketingRequest<{ confirmation: ConfirmationText }>("/api/marketing/confirmation", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
			setDraft(data.confirmation);
			setStatus({ error: false, text: "Salvo. Vale para os próximos cadastros e agendamentos." });
		} catch (error) {
			setStatus({ error: true, text: (error as Error).message });
		} finally {
			setBusy(false);
		}
	}

	const preview = confirmationMessage(sender || "Sua empresa", "agendamento Conversa inicial", "https://exemplo.com/confirmar", readConfirmationInput(draft));

	return (
		<div className="grid gap-6 lg:grid-cols-2">
			<form className="space-y-4 rounded-3xl bg-white p-6" onSubmit={(event) => { event.preventDefault(); void save(); }}>
				<p className="text-sm text-neutral-500">É o e-mail que pede a segunda confirmação nos formulários de captura e nas reuniões com essa opção ligada. A pessoa só entra na lista depois de clicar no botão.</p>
				<label className="block space-y-1"><Label>Assunto</Label><Input value={draft.subject} maxLength={CONFIRMATION_LIMITS.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
				<label className="block space-y-1"><Label>Mensagem</Label><Textarea value={draft.message} rows={7} maxLength={CONFIRMATION_LIMITS.message} onChange={(event) => setDraft({ ...draft, message: event.target.value })} className="resize-y" /></label>
				<label className="block space-y-1"><Label>Texto do botão</Label><Input value={draft.button} maxLength={CONFIRMATION_LIMITS.button} onChange={(event) => setDraft({ ...draft, button: event.target.value })} /></label>
				<p className="text-xs text-neutral-500">Use <code>{"{remetente}"}</code> para o seu nome de envio e <code>{"{origem}"}</code> para o formulário ou a reunião. O link e a frase “{CONFIRMATION_IGNORE}” entram sempre.</p>
				{status && <p role={status.error ? "alert" : "status"} className={status.error ? "text-sm text-red-600" : "text-sm text-green-700"}>{status.text}</p>}
				<div className="flex flex-wrap gap-2">
					<Button type="submit" disabled={busy}>Salvar</Button>
					<Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(DEFAULT_CONFIRMATION_TEXT)}>Voltar ao texto padrão</Button>
				</div>
			</form>
			<section className="space-y-3 rounded-3xl bg-white p-6">
				<Label>Como a pessoa vai ver</Label>
				<p className="break-words text-sm text-neutral-700"><span className="text-neutral-500">Assunto:</span> {preview.subject}</p>
				{/* sandbox without permissions: the preview can neither run anything nor leave the frame. */}
				<iframe title="Prévia do e-mail de confirmação" sandbox="" srcDoc={preview.html} className="h-96 w-full rounded-2xl border border-neutral-200 bg-white" />
			</section>
		</div>
	);
}
