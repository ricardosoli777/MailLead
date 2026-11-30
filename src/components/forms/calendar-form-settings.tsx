"use client";

import { FormBuilder } from "./form-builder";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CalendarForm } from "@/lib/booking/form-library-types";
import { BOOKING_TEMPLATE_PLACEHOLDERS, defaultConfirmation, CONFIRMATION_BODY_MAX, CONFIRMATION_SUBJECT_MAX } from "@/lib/booking/confirmation-utils";
import { useLanguage } from "@/components/language-provider";

export type CalendarCampaign = { id: string; name: string; listId: string; status: string };
export function CalendarFormSettings({ value, onChange, lists, campaigns, canCharge, canMarket }: {
	value: CalendarForm; onChange: (form: CalendarForm) => void; lists: { id: string; name: string }[]; campaigns: CalendarCampaign[]; canCharge: boolean; canMarket: boolean;
}) {
	const { locale } = useLanguage();
	const fallback = defaultConfirmation(locale);
	const set = (patch: Partial<CalendarForm>) => onChange({ ...value, ...patch });
	return <div className="space-y-5">
		<label className="block text-sm font-medium">Nome do formulário<Input value={value.name} maxLength={100} required onChange={event => set({ name: event.target.value })} className="mt-2" /></label>
		<FormBuilder fields={value.intake.fields} onChange={fields => set({ intake: { ...value.intake, fields } })} whatsapp={{ value: value.intake.whatsapp, onChange: whatsapp => set({ intake: { ...value.intake, whatsapp } }) }} />
		<section className="space-y-3 rounded-xl border border-neutral-200 p-4"><h3 className="font-medium">Cobrança</h3>
			<label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!canCharge} checked={!!value.payment} onChange={event => set({ payment: event.target.checked ? { provider: "stripe", currency: "brl", amount: 10000 } : null })} />Cobrar pelo agendamento com Stripe</label>
			{!canCharge && <p className="text-xs text-neutral-500">O administrador principal configura as cobranças.</p>}
			{value.payment && <div className="flex flex-wrap gap-3"><label className="text-sm">Valor<Input type="number" min="1" max="1000000" step="0.01" value={value.payment.amount / 100} onChange={event => set({ payment: { ...value.payment!, amount: Math.round(Number(event.target.value) * 100) } })} className="mt-2" /></label><label className="text-sm">Moeda<Select value={value.payment.currency} onChange={event => set({ payment: { ...value.payment!, currency: event.target.value as "brl" | "usd" | "eur" } })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="brl">BRL</option><option value="usd">USD</option><option value="eur">EUR</option></Select></label></div>}
		</section>
		<section className="space-y-3 rounded-xl border border-neutral-200 p-4"><h3 className="font-medium">Após a reserva</h3>
			<label className="block text-sm">Envio de email<Select value={value.campaignId ? "campaign" : "confirmation"} disabled={!canMarket} onChange={event => set({ campaignId: event.target.value === "campaign" ? campaigns.find(campaign => campaign.listId === value.listId && campaign.status === "active")?.id ?? "" : "" })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="confirmation">Somente email de confirmação</option><option value="campaign" disabled={!campaigns.some(campaign => campaign.listId === value.listId && campaign.status === "active")}>Confirmação seguida de campanha</option></Select></label>
			<label className="block text-sm">Assunto da confirmação<Input value={value.confirmationSubject} maxLength={CONFIRMATION_SUBJECT_MAX} placeholder={fallback.subject} onChange={event => set({ confirmationSubject: event.target.value })} className="mt-2" /></label>
			<label className="block text-sm">Mensagem de confirmação<Textarea value={value.confirmationBody} maxLength={CONFIRMATION_BODY_MAX} rows={6} placeholder={fallback.body} onChange={event => set({ confirmationBody: event.target.value })} className="mt-2" /></label>
			<p className="text-xs text-neutral-500">Deixe vazio para usar a mensagem padrão. Variáveis: {BOOKING_TEMPLATE_PLACEHOLDERS.map(name => `{${name}}`).join(", ")}.</p>
			{canMarket && <><label className="block text-sm">Lista de destino<Select value={value.listId} onChange={event => set({ listId: event.target.value, campaignId: "" })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="">Agendamentos (padrão)</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</Select></label>
			<label className="block text-sm">Campanha / automação após a confirmação<Select value={value.campaignId} onChange={event => set({ campaignId: event.target.value })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="">Somente confirmação</option>{campaigns.filter(campaign => campaign.listId === value.listId && campaign.status === "active").map(campaign => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</Select></label>
			<p className="text-xs text-neutral-500">Selecione uma lista para ver suas automações ativas. A campanha começa depois da confirmação da reserva e respeita a confirmação do contato. Outras automações da lista seguem seus próprios gatilhos.</p>
			<label className="block text-sm">Tags<Input value={value.tags} maxLength={400} onChange={event => set({ tags: event.target.value })} className="mt-2" /></label>
			<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={value.doubleOptIn} onChange={event => set({ doubleOptIn: event.target.checked })} />Exigir dupla confirmação para entrar na lista</label>
			<label className="block text-sm">Aviso de inscrição na lista<Textarea value={value.consentText} maxLength={500} onChange={event => set({ consentText: event.target.value })} className="mt-2" /></label></>}
		</section>
		<label className="block text-sm font-medium">URL da página de obrigado (opcional)<Input type="url" placeholder="https://seusite.com/obrigado" value={value.thankYouUrl} maxLength={2000} onChange={event => set({ thankYouUrl: event.target.value })} className="mt-2" /><span className="mt-2 block text-xs font-normal text-neutral-500">Sem URL, aparece a confirmação do app. Em reservas pagas, o redirecionamento aguarda o pagamento confirmado pela Stripe. Se a reunião exige aprovação, aguarda também a aprovação.</span></label>
	</div>;
}
