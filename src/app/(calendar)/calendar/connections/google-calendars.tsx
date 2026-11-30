"use client";
import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth/client";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { GoogleCalendar, GoogleCalendarSettings } from "@/lib/booking/google-calendars-types";

export function GoogleCalendars() {
	const {t}=useLanguage();
	const [items,setItems]=useState<GoogleCalendar[]>([]),[settings,setSettings]=useState<GoogleCalendarSettings|null>(null);
	const [error,setError]=useState(""),[busy,setBusy]=useState(false),[version,setVersion]=useState(0),[result,setResult]=useState(false);
	const [name,setName]=useState(""),[requestId,setRequestId]=useState(()=>crypto.randomUUID()),[uncertain,setUncertain]=useState(false);
	useEffect(()=>{let active=true;void authFetch('/api/booking/google/calendars').then(async response=>{
		const data=await response.json() as {calendars:GoogleCalendar[];settings:GoogleCalendarSettings;error?:string};
		if(!active)return;if(!response.ok){setError(data.error??'unreachable');return;}
		setItems(data.calendars);setSettings(data.settings);setError("");
	}).catch(()=>{if(active)setError('unreachable');});return()=>{active=false;};},[version]);
	async function send(creating:boolean){
		setBusy(true);setError("");setResult(false);
		try{
			const response=await authFetch('/api/booking/google/calendars',{method:creating?'POST':'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(creating?{name,requestId,zone:Intl.DateTimeFormat().resolvedOptions().timeZone}:settings)});
			const data=await response.json() as {error?:string};
			if(!response.ok){setError(data.error??'unreachable');if(creating&&data.error!=='permission'&&data.error!=='bad_url')setUncertain(true);return;}
			if(creating){setName("");setRequestId(crypto.randomUUID());setUncertain(false);}
			setVersion(v=>v+1);setResult(true);
		}catch{setError('unreachable');if(creating)setUncertain(true);}finally{setBusy(false);}
	}
	function toggle(field:'hidden'|'blocking',id:string){setSettings(value=>value?{...value,[field]:value[field].includes(id)?value[field].filter(item=>item!==id):[...value[field],id]}:value);}
	return <div className="space-y-3 border-t border-neutral-200 pt-3">
		<h3 className="text-sm font-semibold">{t('calendar.googleCalendars.title')}</h3>
		<p className="text-sm text-neutral-600">{t('calendar.googleCalendars.intro')}</p>
		{error&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t(error==='permission'?'calendar.googleCalendars.reconnect':uncertain?'calendar.googleCalendars.uncertain':'calendar.googleCalendars.failed')}</p>}
		{result&&<p role="status" className="text-sm text-green-800">{t('calendar.googleCalendars.saved')}</p>}
		{settings&&<>
			<div className="space-y-2">{items.map(item=><div key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 p-3 text-sm">
				<span className="h-3 w-3 shrink-0 rounded-full" style={{backgroundColor:item.color}}/><span className="min-w-0 flex-1 break-words font-medium">{item.name}</span>
				<label className="flex items-center gap-2"><input type="checkbox" checked={!settings.hidden.includes(item.id)} disabled={busy} onChange={()=>toggle('hidden',item.id)}/>{t('calendar.googleCalendars.show')}</label>
				<label className="flex items-center gap-2"><input type="checkbox" checked={settings.blocking.includes(item.id)} disabled={busy} onChange={()=>toggle('blocking',item.id)}/>{t('calendar.googleCalendars.block')}</label>
			</div>)}</div>
			<label className="block text-sm font-medium">{t('calendar.googleCalendars.destination')}<Select value={settings.destination} onChange={event=>setSettings({...settings,destination:event.target.value})}>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
			<div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={()=>setVersion(v=>v+1)}>{t('calendar.overlay.refresh')}</Button><Button type="button" disabled={busy} onClick={()=>void send(false)}>{t('calendar.googleCalendars.save')}</Button></div>
			<form className="space-y-2 rounded-lg bg-neutral-50 p-3" onSubmit={event=>{event.preventDefault();void send(true);}}>
				<label className="block text-sm font-medium">{t('calendar.googleCalendars.newName')}<Input value={name} onChange={event=>setName(event.target.value)} required maxLength={200} disabled={busy||uncertain}/></label>
				<p className="text-xs text-neutral-600">{t('calendar.googleCalendars.createHint')}</p>
				<Button type="submit" disabled={busy||uncertain||!name.trim()}>{t('calendar.googleCalendars.create')}</Button>
				{uncertain&&<Button type="button" variant="ghost" onClick={()=>{setRequestId(crypto.randomUUID());setUncertain(false);setError("");setVersion(v=>v+1);}}>{t('calendar.googleCalendars.checked')}</Button>}
			</form>
		</>}
	</div>;
}
