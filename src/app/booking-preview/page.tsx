"use client";
import { useEffect, useState } from "react";
import { BookingLandingView } from "@/components/booking/landing-page";
import { readLandingPage } from "@/lib/booking/landing-utils";
import type { BookingLandingPage } from "@/lib/booking/landing-types";
import type { LandingMeeting } from "@/lib/booking/landing-view-types";

/** Receives unsaved content only from the same-origin parent. Never fetches privileged or public drafts. */
export default function BookingPreviewPage() {
	const [data, setData] = useState<{ page: BookingLandingPage; events: LandingMeeting[] } | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		function receive(event: MessageEvent) {
			if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.kind !== "maillead-booking-preview") return;
			try { setData({ page: readLandingPage(event.data.page), events: Array.isArray(event.data.events) ? event.data.events : [] }); setError(""); }
			catch (cause) { setError(cause instanceof Error ? cause.message : "Confira o conteúdo da página."); }
		}
		window.addEventListener("message", receive);
		window.parent.postMessage({ kind: "maillead-booking-preview-ready" }, window.location.origin);
		return () => window.removeEventListener("message", receive);
	}, []);
	return <main className="min-h-dvh">{error ? <p role="alert" className="p-5 text-sm text-red-700">{error}</p> : data ? <BookingLandingView page={data.page} events={data.events} basePath="" preview /> : <p role="status" className="p-5 text-sm text-neutral-500">Abra a prévia pelo editor de página do Calendário.</p>}</main>;
}
