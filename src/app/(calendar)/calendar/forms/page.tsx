"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormFields, PhoneInput } from "@/components/forms/form-fields";
import { CalendarFormSettings, type CalendarCampaign } from "@/components/forms/calendar-form-settings";
import { authFetch } from "@/lib/auth/client";
import { DEFAULT_INTAKE } from "@/lib/booking/intake-utils";
import type { CalendarForm } from "@/lib/booking/form-library-types";
import type { FormAnswers } from "@/lib/forms/types";
import type { BookingEvent } from "../../booking/types";
import { ShareDialog } from "../../booking/share-dialog";
import { confirmDestructive } from "@/components/ui/confirm-dialog";

type Data = { forms: (CalendarForm & { meetingIds?: string[] })[]; lists: { id: string; name: string }[]; campaigns: CalendarCampaign[]; canCharge: boolean; canMarket: boolean };
const empty = (): CalendarForm => ({ id: "", name: "", intake: structuredClone(DEFAULT_INTAKE), payment: null, confirmationSubject: "", confirmationBody: "", thankYouUrl: "", listId: "", tags: "", consentText: "", doubleOptIn: false, campaignId: "" });
export default function CalendarFormsPage() {
	const [data, setData] = useState<Data | null>(null);
	const [events, setEvents] = useState<BookingEvent[]>([]);
	const [username, setUsername] = useState("");
	const [draft, setDraft] = useState<CalendarForm | null>(null);
	const [preview, setPreview] = useState<CalendarForm | null>(null);
	const [answers, setAnswers] = useState<FormAnswers>({});
	const [phone, setPhone] = useState("");
	const [sharing, setSharing] = useState<BookingEvent | null>(null);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	const [dirty, setDirty] = useState(false);
	const editorRef = useRef<HTMLFormElement>(null);
	const previewRef = useRef<HTMLElement>(null);
	const draftId = draft?.id;
	useEffect(() => { if (draftId !== undefined) editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [draftId]);
	useEffect(() => { if (preview) previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [preview]);
	async function load() {
		const [a, b] = await Promise.all([authFetch("/api/booking/forms"), authFetch("/api/booking")]);
		if (!a.ok || !b.ok) throw new Error("Não foi possível carregar os formulários. Tente novamente.");
		const [forms, meetings] = await Promise.all([a.json() as Promise<Data>, b.json() as Promise<{ events: BookingEvent[]; username: string }>]);
		setData(forms); setEvents(meetings.events); setUsername(meetings.username);
	}
	useEffect(() => { void Promise.resolve().then(load).catch(error => setMessage(error.message)).finally(() => setLoading(false)); }, []);
	async function save() {
		if (!draft) return;
		setBusy(true); setMessage("");
		try {
			const response = await authFetch("/api/booking/forms", { method: draft.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
			const result = await response.json() as { error?: string };
			if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
			setDraft(null); setDirty(false); setMessage("Formulário salvo. Ele está na lista abaixo e pode ser selecionado nos tipos de reunião."); await load();
		} catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível salvar."); } finally { setBusy(false); }
	}
	async function remove(form: CalendarForm) {
		if (!await confirmDestructive({ title: "Excluir formulário?", message: `Excluir ${form.name}? Tipos de reunião e reservas não serão excluídos.`, confirmLabel: "Excluir" })) return;
		setBusy(true); setMessage("");
		try {
			const response = await authFetch(`/api/booking/forms?id=${encodeURIComponent(form.id)}`, { method: "DELETE" });
			const result = await response.json() as { error?: string };
			if (!response.ok) throw new Error(result.error || "Não foi possível excluir.");
			setPreview(null); await load(); setMessage("Formulário excluído.");
		} catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível excluir."); } finally { setBusy(false); }
	}
	function edit(form: CalendarForm) { setDraft(structuredClone(form)); setDirty(false); setPreview(null); setMessage(""); }
	return <div className="h-full overflow-y-auto p-4 md:p-6"><div className="mx-auto max-w-5xl space-y-5">
		<div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Formulários de reserva</h2><p className="mt-1 text-sm text-neutral-500">Crie aqui e reutilize em vários tipos de reunião.</p></div><Button disabled={busy || !!draft || !data} onClick={() => edit(empty())}>Criar formulário</Button></div>
		{message && <p role="status" className="rounded-xl bg-neutral-100 p-3 text-sm">{message}</p>}
		{loading && <div role="progressbar" aria-label="Carregando formulários" className="h-24 animate-pulse rounded-xl bg-neutral-100" />}
		{!loading && !data && <Button variant="outline" onClick={() => void load().catch(error => setMessage(error.message))}>Tentar novamente</Button>}
		{draft && data && <form ref={editorRef} onSubmit={event => { event.preventDefault(); void save(); }} className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-4 md:p-6"><h2 className="font-semibold">{draft.id ? "Editar formulário" : "Criar formulário"}</h2><fieldset disabled={busy}><CalendarFormSettings value={draft} onChange={value => { setDraft(value); setDirty(true); }} lists={data.lists} campaigns={data.campaigns} canCharge={data.canCharge} canMarket={data.canMarket} /></fieldset><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? "Salvando…" : draft.id ? "Salvar formulário" : "Criar formulário"}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setPreview(draft); setAnswers({}); }}>Visualizar formulário</Button><Button type="button" variant="outline" disabled={busy} onClick={async () => { if (!dirty || await confirmDestructive({ title: "Descartar alterações?", message: "As alterações não salvas serão descartadas.", confirmLabel: "Descartar" })) { setDraft(null); setDirty(false); } }}>Cancelar</Button></div></form>}
		{data && !data.forms.length && <p className="rounded-2xl border border-dashed border-neutral-300 p-6 text-sm text-neutral-500">Nenhum formulário salvo. Clique em Criar formulário. Os campos de reuniões existentes continuam funcionando.</p>}
		<div className="grid gap-3 md:grid-cols-2">{data?.forms.map(form => <article key={form.id} className="min-w-0 space-y-3 rounded-2xl border border-neutral-200 bg-white p-4"><h3 className="truncate font-medium">{form.name}</h3><p className="text-sm text-neutral-500">{form.intake.fields.length} campos personalizados · {form.meetingIds?.length ?? 0} tipos de reunião · {form.payment ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: form.payment.currency }).format(form.payment.amount / 100) : "Sem cobrança"}</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !!draft} onClick={() => edit(form)}>Editar</Button><Button variant="outline" onClick={() => { setPreview(form); setAnswers({}); }}>Visualizar formulário</Button><Button variant="outline" disabled={busy || !!draft} onClick={() => void remove(form)}>Excluir</Button></div>{events.filter(event => event.calendarFormId === form.id).map(event => <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-sm"><span>{event.name}</span><Button variant="ghost" onClick={() => setSharing(event)}>Compartilhar</Button></div>)}<Link href="/booking" className="inline-block text-sm text-blue-700 underline">Usar em um tipo de reunião</Link></article>)}</div>
		{preview && <section ref={previewRef} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Prévia: {preview.name}</h2><Button variant="outline" onClick={() => setPreview(null)}>Fechar prévia</Button></div><p className="text-xs text-neutral-500">Prévia interativa dos campos. Nenhuma reserva ou cobrança será criada aqui. Data e horário são escolhidos na página da reunião.</p><label className="block text-sm">Nome<Input placeholder="Seu nome" className="mt-2" /></label><label className="block text-sm">Email<Input type="email" placeholder="seu@email.com" className="mt-2" /></label><FormFields fields={preview.intake.fields} values={answers} onChange={setAnswers} />{preview.intake.whatsapp.enabled && <PhoneInput label="WhatsApp" value={phone} onChange={setPhone} />}<Button disabled>{preview.payment ? "Reservar e pagar" : "Confirmar reserva"}</Button></section>}
		{sharing && <ShareDialog username={username} event={sharing} onClose={() => setSharing(null)} />}
		{data && events.some(event => !event.calendarFormId) && !draft && <label className="block rounded-xl border border-neutral-200 p-4 text-sm">Copiar campos de uma reunião existente<Select value="" onChange={event => { const meeting = events.find(item => item.id === event.target.value); if (meeting) edit({ ...empty(), name: meeting.name, intake: structuredClone(meeting.intake ?? DEFAULT_INTAKE), payment: meeting.options?.payment ?? null, confirmationSubject: meeting.confirmationSubject ?? "", confirmationBody: meeting.confirmationBody ?? "", listId: meeting.marketingListId ?? "", tags: meeting.marketingTags ?? "", consentText: meeting.marketingConsent ?? "", doubleOptIn: meeting.marketingDoubleOptIn ?? false }); }} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="">Selecione para criar uma cópia independente</option>{events.filter(event => !event.calendarFormId).map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</Select></label>}
	</div></div>;
}
