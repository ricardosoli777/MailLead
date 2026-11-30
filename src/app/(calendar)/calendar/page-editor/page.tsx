"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { confirmDestructive } from "@/components/ui/confirm-dialog";
import { LandingPreview } from "@/components/booking/landing-preview";
import { authFetch } from "@/lib/auth/client";
import { LANDING_SECTION_LABELS, MAX_LANDING_SECTIONS, newLandingSection } from "@/lib/booking/landing-utils";
import type { BookingLandingPage, LandingEditorData, LandingSection, LandingSectionType } from "@/lib/booking/landing-types";
import type { LandingMeeting } from "@/lib/booking/landing-view-types";

type Data = LandingEditorData & { events: LandingMeeting[] };
const card = "space-y-4 rounded-2xl border border-neutral-200 bg-white p-4";
const additions: LandingSectionType[] = ["text", "benefits", "faq"];

export default function BookingPageEditor() {
	const [data, setData] = useState<Data | null>(null);
	const [page, setPage] = useState<BookingLandingPage | null>(null);
	const [dirty, setDirty] = useState(false);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	async function load() {
		const response = await authFetch("/api/booking/page");
		if (!response.ok) throw new Error("Não foi possível carregar a página de agendamento.");
		const result = await response.json() as Data;
		setData(result); setPage(result.draft); setDirty(false);
	}
	useEffect(() => { void Promise.resolve().then(load).catch(error => setMessage(error.message)).finally(() => setLoading(false)); }, []);
	function change(value: BookingLandingPage) { setPage(value); setDirty(true); setMessage(""); }
	function sectionChange(id: string, patch: Partial<LandingSection>) {
		if (page) change({ ...page, sections: page.sections.map(section => section.id === id ? { ...section, ...patch } : section) });
	}
	function move(index: number, direction: number) {
		if (!page || index === 0 || index + direction < 1 || index + direction >= page.sections.length) return;
		const sections = [...page.sections]; [sections[index], sections[index + direction]] = [sections[index + direction], sections[index]]; change({ ...page, sections });
	}
	async function act(action: "save" | "publish" | "unpublish") {
		if (!data || !page) return;
		if (action === "unpublish" && !await confirmDestructive({ title: "Retirar a landing page do ar?", message: "O link volta à lista padrão de reuniões. Seu rascunho e suas reservas serão mantidos.", confirmLabel: "Retirar do ar" })) return;
		setBusy(true); setMessage("");
		try {
			const response = await authFetch("/api/booking/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, page: action === "save" ? page : undefined, revision: data.revision, publishedRevision: data.publishedRevision }) });
			const result = await response.json() as Partial<LandingEditorData> & { error?: string };
			if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
			if (action === "save" && result.draft) { setPage(result.draft); setDirty(false); setData({ ...data, draft: result.draft, revision: result.revision ?? null }); setMessage("Rascunho salvo. A página pública ainda não mudou."); }
			else { setData({ ...data, publishedRevision: result.publishedRevision ?? null, publishedAt: result.publishedAt ?? null }); setMessage(action === "publish" ? "Página publicada. O link público já mostra esta versão." : "Landing page retirada do ar. O link voltou à lista padrão."); }
		} catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível salvar."); }
		finally { setBusy(false); }
	}
	return <div className="h-full overflow-y-auto p-4 md:p-6"><div className="mx-auto max-w-[1600px] space-y-5">
		<div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold">Página de agendamento</h2><p className="mt-1 text-sm text-neutral-500">Monte sua landing page. Salvar rascunho não publica as alterações.</p></div>{data?.username && <Button asChild variant="outline"><a href={`/c/${encodeURIComponent(data.username)}`} target="_blank" rel="noopener noreferrer">Ver página pública</a></Button>}</div>
		{message && <p role="status" className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-700">{message}</p>}
		{loading ? <div role="progressbar" aria-label="Carregando editor" className="h-32 animate-pulse rounded-xl bg-neutral-100" /> : !page || !data ? <Button onClick={() => void load().catch(error => setMessage(error.message))}>Tentar novamente</Button> : <>
			<div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-sm"><span className="mr-auto text-xs text-neutral-600">{dirty ? "Alterações não salvas" : data.revision ? "Rascunho salvo" : "Página inicial ainda não salva"} · {data.publishedRevision ? data.publishedRevision === data.revision && !dirty ? "Versão publicada" : "Há uma versão publicada" : "Lista padrão no ar"}</span><Button disabled={busy || !dirty && !!data.revision} onClick={() => void act("save")}>Salvar rascunho</Button><Button variant="outline" disabled={busy || dirty || !data.revision || data.revision === data.publishedRevision} onClick={() => void act("publish")}>Publicar página</Button>{data.publishedRevision && <Button variant="ghost" disabled={busy} onClick={() => void act("unpublish")}>Retirar do ar</Button>}<Button asChild variant="ghost"><a href="#landing-page-preview">Ver prévia</a></Button><Button variant="ghost" disabled={busy} onClick={async () => { if (!dirty || await confirmDestructive({ title: "Recarregar rascunho?", message: "As alterações não salvas serão descartadas.", confirmLabel: "Recarregar" })) void load().catch(error => setMessage(error.message)); }}>Recarregar</Button></div>
			<div className="grid min-w-0 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
				<fieldset disabled={busy} className="min-w-0 space-y-4">
					<section className={card}><h3 className="font-semibold">Aparência e agendamentos</h3><div className="grid grid-cols-2 gap-3"><label className="block text-sm">Aparência<Select value={page.appearance} onChange={event => change({ ...page, appearance: event.target.value === "dark" ? "dark" : "light" })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="light">Clara</option><option value="dark">Escura</option></Select></label><label className="block text-sm">Cor dos botões<Input type="color" value={page.accent} onChange={event => change({ ...page, accent: event.target.value })} className="mt-2 h-10 w-full p-1" /></label></div><label className="block text-sm">Texto do botão de agendamento<Input value={page.ctaLabel} maxLength={60} onChange={event => change({ ...page, ctaLabel: event.target.value })} className="mt-2" /></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={page.meetingIds === null} onChange={event => change({ ...page, meetingIds: event.target.checked ? null : data.events.map(item => item.id) })} className="mt-1" />Mostrar todos os tipos de reunião públicos e ativos</label>{page.meetingIds !== null && <div className="space-y-2">{!data.events.length && <p className="text-xs text-neutral-500">Crie e ative um tipo de reunião primeiro.</p>}{data.events.map(event => <label key={event.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={page.meetingIds!.includes(event.id)} onChange={input => change({ ...page, meetingIds: input.target.checked ? [...page.meetingIds!, event.id] : page.meetingIds!.filter(id => id !== event.id) })} className="mt-1" />{event.name}</label>)}</div>}<p className="text-xs text-neutral-500">Reuniões privadas por convite não aparecem na página. Cada reunião continua com seu link próprio em Tipos de reunião &gt; Compartilhar.</p></section>
					{page.sections.map((section, index) => <section key={section.id} className={card} aria-label={`Editar seção ${LANDING_SECTION_LABELS[section.type]}`}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{index + 1}. {LANDING_SECTION_LABELS[section.type]}</h3><div className="flex gap-1"><Button type="button" variant="ghost" size="sm" disabled={index < 2} onClick={() => move(index, -1)}>Subir</Button><Button type="button" variant="ghost" size="sm" disabled={index === 0 || index === page.sections.length - 1} onClick={() => move(index, 1)}>Descer</Button></div></div>{!["hero", "meetings"].includes(section.type) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={section.enabled} onChange={event => sectionChange(section.id, { enabled: event.target.checked })} />Mostrar seção</label>}<label className="block text-sm">{section.type === "hero" ? "Título principal" : "Título da seção"}<Input value={section.title} maxLength={160} onChange={event => sectionChange(section.id, { title: event.target.value })} className="mt-2" /></label><label className="block text-sm">Texto<Textarea value={section.body} maxLength={4000} rows={4} onChange={event => sectionChange(section.id, { body: event.target.value })} className="mt-2" /></label>
						{section.type === "hero" && <><label className="block text-sm">URL da imagem (opcional)<Input type="url" value={section.imageUrl} placeholder="https://seusite.com/imagem.jpg" maxLength={2000} onChange={event => sectionChange(section.id, { imageUrl: event.target.value })} className="mt-2" /></label>{section.imageUrl && <label className="block text-sm">Descrição da imagem para leitores de tela<Input value={section.imageAlt} maxLength={240} onChange={event => sectionChange(section.id, { imageAlt: event.target.value })} className="mt-2" /></label>}<p className="text-xs text-neutral-500">Use uma imagem sua hospedada em uma URL https pública. Não há upload de imagem nesta etapa.</p></>}
						{["benefits", "faq"].includes(section.type) && <div className="space-y-3">{section.items.map((item, i) => <div key={i} className="space-y-2 rounded-xl bg-neutral-50 p-3"><Input aria-label={`${section.type === "faq" ? "Pergunta" : "Benefício"} ${i + 1}`} value={item.title} maxLength={160} onChange={event => sectionChange(section.id, { items: section.items.map((entry, at) => at === i ? { ...entry, title: event.target.value } : entry) })} /><Textarea aria-label={`Detalhes do item ${i + 1}`} value={item.body} maxLength={1200} rows={3} onChange={event => sectionChange(section.id, { items: section.items.map((entry, at) => at === i ? { ...entry, body: event.target.value } : entry) })} /><Button type="button" variant="ghost" size="sm" onClick={() => sectionChange(section.id, { items: section.items.filter((_, at) => at !== i) })}>Remover item</Button></div>)}<Button type="button" variant="outline" size="sm" disabled={section.items.length >= 12} onClick={() => sectionChange(section.id, { items: [...section.items, { title: "Novo item", body: "" }] })}>Adicionar item</Button></div>}
						{!["hero", "meetings"].includes(section.type) && <Button type="button" variant="ghost" size="sm" onClick={() => change({ ...page, sections: page.sections.filter(item => item.id !== section.id) })}>Remover seção</Button>}
					</section>)}
					<section className={card}><h3 className="font-semibold">Adicionar seção</h3><div className="flex flex-wrap gap-2">{additions.map(type => <Button key={type} variant="outline" type="button" size="sm" disabled={page.sections.length >= MAX_LANDING_SECTIONS} onClick={() => change({ ...page, sections: [...page.sections, newLandingSection(type, crypto.randomUUID())] })}>{LANDING_SECTION_LABELS[type]}</Button>)}</div><p className="text-xs text-neutral-500">Apresentação e agendamentos permanecem na página. As demais seções podem ser ocultadas, removidas e reordenadas.</p></section>
				</fieldset>
				<div id="landing-page-preview" className="min-w-0 scroll-mt-40 lg:sticky lg:top-24"><LandingPreview page={page} events={data.events} /></div>
			</div>
		</>}
	</div></div>;
}
