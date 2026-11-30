"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { BookingLandingPage } from "@/lib/booking/landing-types";
import type { LandingMeeting } from "@/lib/booking/landing-view-types";

const SIZES = [{ label: "Desktop", width: 1120 }, { label: "Tablet", width: 768 }, { label: "Celular", width: 390 }];
export function LandingPreview({ page, events }: { page: BookingLandingPage; events: LandingMeeting[] }) {
	const [width, setWidth] = useState(1120);
	const [available, setAvailable] = useState(600);
	const ref = useRef<HTMLIFrameElement>(null);
	const wrapper = useRef<HTMLDivElement>(null);
	const send = useCallback(() => ref.current?.contentWindow?.postMessage({ kind: "maillead-booking-preview", page, events }, window.location.origin), [page, events]);
	useEffect(() => {
		if (!wrapper.current) return;
		const observer = new ResizeObserver(entries => setAvailable(entries[0]?.contentRect.width || 600));
		observer.observe(wrapper.current); return () => observer.disconnect();
	}, []);
	useEffect(() => { send(); }, [send]);
	useEffect(() => {
		const ready = (event: MessageEvent) => { if (event.origin === window.location.origin && event.source === ref.current?.contentWindow && event.data?.kind === "maillead-booking-preview-ready") send(); };
		window.addEventListener("message", ready); return () => window.removeEventListener("message", ready);
	}, [send]);
	const scale = Math.min(1, available / width);
	return <section aria-label="Prévia responsiva" className="min-w-0 space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
		<div role="group" aria-label="Tamanho da prévia" className="flex flex-wrap gap-2">{SIZES.map(size => <Button key={size.width} type="button" size="sm" variant={width === size.width ? "default" : "outline"} aria-pressed={width === size.width} onClick={() => setWidth(size.width)}>{size.label}</Button>)}</div>
		<p className="text-xs text-neutral-500">{width}px · {Math.round(scale * 100)}% da escala. Role dentro da prévia. Os botões de reunião não criam reservas aqui.</p>
		<div ref={wrapper} className="w-full overflow-hidden"><div style={{ width: width * scale, height: 820 * scale }} className="mx-auto overflow-hidden rounded-xl border border-neutral-300 bg-white"><iframe ref={ref} src="/booking-preview" title="Prévia da página de agendamento" onLoad={send} style={{ width, height: 820, transform: `scale(${scale})`, transformOrigin: "top left", border: 0 }} /></div></div>
	</section>;
}
