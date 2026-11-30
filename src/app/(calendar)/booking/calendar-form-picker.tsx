"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Select } from "@/components/ui/select";
import { authFetch } from "@/lib/auth/client";
import type { CalendarForm } from "@/lib/booking/form-library-types";
import type { CalendarCampaign } from "@/components/forms/calendar-form-settings";
import type { BookingForm } from "./types";

export function CalendarFormPicker({ form, onChange }: { form: BookingForm; onChange: (value: BookingForm) => void }) {
	const [forms, setForms] = useState<CalendarForm[]>([]);
	const [campaigns, setCampaigns] = useState<CalendarCampaign[]>([]);
	const [failed, setFailed] = useState(false);
	const [loading, setLoading] = useState(true);
	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/forms").then(async response => {
			if (!response.ok) throw new Error();
			const data = await response.json() as { forms: CalendarForm[]; campaigns: CalendarCampaign[] };
			if (active) { setForms(data.forms); setCampaigns(data.campaigns); }
		}).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, []);
	return <div className="space-y-3">
		<label className="block text-sm font-medium">Formulário de reserva<Select disabled={loading || failed} value={form.calendarFormId ?? ""} onChange={event => {
			const selected = forms.find(item => item.id === event.target.value);
			if (!selected) { onChange({ ...form, calendarFormId: "", options: { ...form.options, campaignId: "" } }); return; }
			onChange({ ...form, calendarFormId: selected.id, intake: selected.intake, confirmationSubject: selected.confirmationSubject, confirmationBody: selected.confirmationBody, options: { ...form.options, payment: selected.payment ?? undefined, campaignId: selected.campaignId }, marketingListId: selected.listId, marketingTags: selected.tags, marketingConsent: selected.consentText, marketingDoubleOptIn: selected.doubleOptIn });
		}} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="">{loading ? "Carregando…" : "Campos exclusivos desta reunião"}</option>{forms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
		{failed && <p role="alert" className="text-xs text-red-700">Não foi possível carregar a biblioteca. Feche e abra novamente o editor.</p>}
		<Link href="/calendar/forms" className="text-sm text-blue-700 underline">Criar ou gerenciar formulários no Calendário</Link>
		{form.calendarFormId && <><p className="text-xs text-neutral-500">Campos, cobrança, confirmação e página de obrigado vêm do formulário selecionado. Alterações no formulário valem para todas as reuniões vinculadas.</p><label className="block text-sm">Campanha após a confirmação<Select value={form.options.campaignId ?? forms.find(item => item.id === form.calendarFormId)?.campaignId ?? ""} onChange={event => onChange({ ...form, options: { ...form.options, campaignId: event.target.value } })} containerClassName="mt-2 flex w-full" className="h-10 w-full"><option value="">Somente confirmação</option>{campaigns.filter(campaign => campaign.listId === form.marketingListId && campaign.status === "active").map(campaign => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</Select></label><p className="text-xs text-neutral-500">A lista de destino pode ser ajustada nos detalhes desta reunião. A campanha deve pertencer à mesma lista.</p></>}
	</div>;
}
