"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FormBuilder } from "@/components/forms/form-builder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { formFromEvent } from "../../booking/utils";
import type { BookingEvent, BookingForm } from "../../booking/types";

export default function CalendarFormsPage() {
	const { t } = useLanguage();
	const [events, setEvents] = useState<BookingEvent[]>([]);
	const [lists, setLists] = useState<{ id: string; name: string }[] | null>(null);
	const [id, setId] = useState("");
	const [form, setForm] = useState<BookingForm | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [dirty, setDirty] = useState(false);
	const [message, setMessage] = useState("");
	useEffect(() => {
		let active = true;
		void authFetch("/api/booking").then(async response => {
			if (!response.ok) throw new Error();
			const data = await response.json() as { events: BookingEvent[]; marketingLists: { id: string; name: string }[] | null };
			if (!active) return;
			setEvents(data.events); setLists(data.marketingLists);
			if (data.events[0]) { setId(data.events[0].id); setForm(formFromEvent(data.events[0])); }
		}).catch(() => { if (active) setMessage(t("booking.loadFailed")); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [t]);
	function change(value: BookingForm) { setForm(value); setDirty(true); setMessage(""); }
	async function save() {
		if (!form) return;
		setSaving(true); setMessage("");
		try {
			const response = await authFetch(`/api/booking/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
			const data = await response.json() as { event?: BookingEvent; error?: string; marketingLists?: { id: string; name: string }[] };
			if (!response.ok || !data.event) throw new Error(data.error || t("booking.saveFailed"));
			const saved = data.event;
			setEvents(current => current.map(event => event.id === id ? saved : event)); setForm(formFromEvent(saved));
			if (data.marketingLists) setLists(data.marketingLists);
			setDirty(false); setMessage(t("booking.saved"));
		} catch (error) { setMessage(error instanceof Error ? error.message : t("booking.saveFailed")); }
		finally { setSaving(false); }
	}
	return <div className="h-full overflow-y-auto p-4 md:p-6"><div className="mx-auto max-w-5xl space-y-5">
		<p className="text-sm text-neutral-600">{t("formBuilder.bookingHint")}</p>
		{message && <p role="status" className="text-sm text-neutral-700">{message}</p>}
		{loading ? <div role="progressbar" aria-label={t("calendar.menu.forms")} className="h-24 animate-pulse rounded-xl bg-neutral-100" /> : !form ? <Link href="/booking" className="text-blue-700 underline">{t("calendar.menu.bookingTypes")}</Link> : <>
			<div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-sm font-medium">{t("calendar.menu.bookingTypes")}<Select value={id} disabled={saving || dirty} onChange={event => { const selected = events.find(item => item.id === event.target.value); if (selected) { setId(selected.id); setForm(formFromEvent(selected)); setMessage(""); } }} containerClassName="mt-2">{events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</Select></label><Button disabled={saving || !dirty} onClick={() => void save()}>{t("calendar.emails.save")}</Button>{dirty && <Button variant="outline" disabled={saving} onClick={() => { const saved = events.find(event => event.id === id); if (saved) setForm(formFromEvent(saved)); setDirty(false); }}>{t("common.cancel")}</Button>}</div>
			<fieldset disabled={saving} className="min-w-0 space-y-5">
				<div className="rounded-2xl border border-neutral-200 bg-white p-4 md:p-6"><FormBuilder fields={form.intake.fields} onChange={fields => change({ ...form, intake: { ...form.intake, fields } })} whatsapp={{ value: form.intake.whatsapp, onChange: whatsapp => change({ ...form, intake: { ...form.intake, whatsapp } }) }} /></div>
				{lists && <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 md:p-6">
					<p className="font-medium">{t("booking.editor.marketing")}</p><p className="text-sm text-neutral-500">{t("booking.editor.marketingHint")}</p>
					<label className="block text-sm">{t("booking.editor.marketingList")}<Select value={form.marketingListId} onChange={event => change({ ...form, marketingListId: event.target.value, marketingNewList: "" })} containerClassName="mt-2"><option value="">{t("booking.editor.marketingListDefault")}</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</Select></label>
					<label className="block text-sm">{t("booking.editor.marketingNewListName")}<Input value={form.marketingNewList} maxLength={100} onChange={event => change({ ...form, marketingNewList: event.target.value, marketingListId: "" })} className="mt-2" /></label>
					<label className="block text-sm">{t("booking.editor.marketingTags")}<Input value={form.marketingTags} maxLength={400} onChange={event => change({ ...form, marketingTags: event.target.value })} className="mt-2" /></label>
					<label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={form.marketingDoubleOptIn} onChange={event => change({ ...form, marketingDoubleOptIn: event.target.checked })} className="mt-1 accent-blue-600" /><span>{t("booking.editor.marketingConfirm")}<span className="mt-1 block text-xs text-neutral-500">{t("booking.editor.marketingConfirmHint")}</span></span></label>
					<label className="block text-sm">{t("booking.editor.marketingNotice")}<Textarea value={form.marketingConsent} maxLength={500} onChange={event => change({ ...form, marketingConsent: event.target.value })} className="mt-2" /></label>
				</div>}
			</fieldset>
		</>}
	</div></div>;
}
