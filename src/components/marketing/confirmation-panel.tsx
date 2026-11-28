"use client";

// The e-mail that asks for the second confirmation: a general one, and one per meeting, form or list.
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ConfirmationItem, ConfirmationText } from "@/lib/marketing/confirmation-types";
import { CONFIRMATION_IGNORE, CONFIRMATION_LIMITS, DEFAULT_CONFIRMATION_TEXT, confirmationMessage, readConfirmationInput } from "@/lib/marketing/confirmation-utils";
import { draftConfirmationFor } from "./draft-confirmation";
import { marketingRequest } from "./marketing-request";

type Data = { confirmation: ConfirmationText; sender: string; items: ConfirmationItem[] };

const KINDS = { booking: "Reunião", form: "Formulário", list: "Lista" } as const;
const itemKey = (item: ConfirmationItem) => `${item.kind}:${item.id}`;
const status = (item: ConfirmationItem) => (item.draft ? "Aguardando aprovação" : item.approved ? "Aprovado" : "Usa o geral");

export function ConfirmationPanel() {
	const [data, setData] = useState<Data | null>(null);
	/** Empty is the general message. */
	const [selected, setSelected] = useState("");
	const [draft, setDraft] = useState<ConfirmationText>(DEFAULT_CONFIRMATION_TEXT);
	const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
	const [busy, setBusy] = useState(true);

	const show = useCallback((next: Data, key: string) => {
		const item = next.items.find((entry) => itemKey(entry) === key);
		setSelected(item ? key : "");
		setDraft(item?.draft ?? item?.approved ?? next.confirmation);
	}, []);

	const load = useCallback(async (key: string) => {
		const next = await marketingRequest<Data>("/api/marketing/confirmation");
		setData(next);
		show(next, key);
	}, [show]);

	useEffect(() => {
		marketingRequest<Data>("/api/marketing/confirmation")
			.then((next) => { setData(next); show(next, ""); })
			.catch((error: Error) => setMessage({ error: true, text: error.message }))
			.finally(() => setBusy(false));
	}, [show]);

	async function run(action: () => Promise<string>) {
		setBusy(true);
		setMessage(null);
		try {
			const text = await action();
			await load(selected);
			setMessage({ error: false, text });
		} catch (error) {
			setMessage({ error: true, text: (error as Error).message });
		} finally {
			setBusy(false);
		}
	}

	const item = data?.items.find((entry) => itemKey(entry) === selected);
	const target = item ? { kind: item.kind, id: item.id } : {};

	const save = () => run(async () => {
		await marketingRequest("/api/marketing/confirmation", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, ...target }) });
		return item ? "Aprovado. Vale para os próximos cadastros." : "Salvo. Vale para os próximos cadastros.";
	});

	const generate = () => run(async () => {
		const result = await draftConfirmationFor(item!.kind, item!.id, item!.name, item!.about, true);
		if (!result.hasAi) throw new Error("Configure a IA em Marketing > IA neste navegador.");
		return "A IA escreveu um texto novo. Revise e aprove.";
	});

	const dropOwn = () => run(async () => {
		await marketingRequest(`/api/marketing/confirmation?kind=${item!.kind}&id=${encodeURIComponent(item!.id)}`, { method: "DELETE" });
		return "Voltou a usar o texto geral.";
	});

	const preview = confirmationMessage(data?.sender || "Sua empresa", item?.name || "Conversa inicial", "https://exemplo.com/confirmar", readConfirmationInput(draft));

	return (
		<div className="space-y-6">
			<section className="space-y-3 rounded-3xl bg-white p-6">
				<p className="text-sm text-neutral-500">É o e-mail que pede a segunda confirmação. A pessoa só entra na lista depois de clicar no botão. O texto escrito pela IA só é enviado depois que você aprovar.</p>
				<div className="flex flex-wrap gap-2" role="group" aria-label="Qual e-mail">
					{[{ key: "", label: "Geral", state: "Para quem não tem um próprio" }, ...(data?.items ?? []).map((entry) => ({ key: itemKey(entry), label: `${KINDS[entry.kind]}: ${entry.name}`, state: status(entry) }))].map((option) => (
						<button key={option.key} type="button" aria-pressed={selected === option.key} onClick={() => { setMessage(null); show(data!, option.key); }} disabled={!data}
							className={clsx("max-w-full rounded-2xl border px-4 py-2 text-left", selected === option.key ? "border-blue-600 bg-blue-50" : "border-neutral-200 hover:border-neutral-300")}>
							<span className="block truncate text-sm font-medium text-neutral-900">{option.label}</span>
							<span className={clsx("block text-xs", option.state === "Aguardando aprovação" ? "text-amber-700" : "text-neutral-500")}>{option.state}</span>
						</button>
					))}
				</div>
			</section>
			<div className="grid gap-6 lg:grid-cols-2">
				<form className="space-y-4 rounded-3xl bg-white p-6" onSubmit={(event) => { event.preventDefault(); void save(); }}>
					<label className="block space-y-1"><Label>Assunto</Label><Input value={draft.subject} maxLength={CONFIRMATION_LIMITS.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
					<label className="block space-y-1"><Label>Mensagem</Label><Textarea value={draft.message} rows={7} maxLength={CONFIRMATION_LIMITS.message} onChange={(event) => setDraft({ ...draft, message: event.target.value })} className="resize-y" /></label>
					<label className="block space-y-1"><Label>Texto do botão</Label><Input value={draft.button} maxLength={CONFIRMATION_LIMITS.button} onChange={(event) => setDraft({ ...draft, button: event.target.value })} /></label>
					<p className="text-xs text-neutral-500">Use <code>{"{remetente}"}</code> para o seu nome de envio e <code>{"{origem}"}</code> para o formulário ou a reunião. O link e a frase “{CONFIRMATION_IGNORE}” entram sempre.</p>
					{message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-red-600" : "text-sm text-green-700"}>{message.text}</p>}
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={busy}>{item ? "Aprovar e usar" : "Salvar"}</Button>
						{item && <Button type="button" variant="outline" disabled={busy} onClick={() => void generate()}>Escrever com IA</Button>}
						{item ? <Button type="button" variant="outline" disabled={busy || (!item.draft && !item.approved)} onClick={() => void dropOwn()}>Usar o texto geral</Button>
							: <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(DEFAULT_CONFIRMATION_TEXT)}>Voltar ao texto padrão</Button>}
					</div>
				</form>
				<section className="space-y-3 rounded-3xl bg-white p-6">
					<Label>Como a pessoa vai ver</Label>
					<p className="break-words text-sm text-neutral-700"><span className="text-neutral-500">Assunto:</span> {preview.subject}</p>
					{/* sandbox without permissions: the preview can neither run anything nor leave the frame. */}
					<iframe title="Prévia do e-mail de confirmação" sandbox="" srcDoc={preview.html} className="h-96 w-full rounded-2xl border border-neutral-200 bg-white" />
				</section>
			</div>
		</div>
	);
}
