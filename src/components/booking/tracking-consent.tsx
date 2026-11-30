"use client";

import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { startTracking, stopTracking } from "@/lib/booking/tracking-client";
import type { BookingTracking } from "@/lib/booking/tracking-types";
import { safeToTrack } from "@/lib/booking/tracking-utils";
import type { TrackingConsentProps } from "./tracking-consent-types";

type Choice = "yes" | "no" | "ask";

// A different set of trackers asks again.
const storageKey = (tracking: BookingTracking) => `ml-consent:${tracking.ga4}:${tracking.metaPixel}`;

function readChoice(key: string): Choice {
	try {
		const value = window.localStorage.getItem(key);
		return value === "yes" || value === "no" ? value : "ask";
	} catch {
		return "ask";
	}
}

function saveChoice(key: string, choice: Choice) {
	try { window.localStorage.setItem(key, choice); } catch { /* Without storage the question comes back next visit. */ }
}

export function TrackingConsent({ tracking: given }: TrackingConsentProps) {
	const { t } = useLanguage();
	const ga4 = given?.ga4 ?? "";
	const metaPixel = given?.metaPixel ?? "";
	// The page refetches its data; the same identifiers must not count as a new visit.
	const tracking = useMemo(() => (ga4 || metaPixel ? { ga4, metaPixel } : null), [ga4, metaPixel]);
	const [choice, setChoice] = useState<Choice | null>(null);

	useEffect(() => {
		if (!tracking || !safeToTrack(window.location.search)) return;
		let active = true;
		void Promise.resolve().then(() => {
			if (!active) return;
			const saved = readChoice(storageKey(tracking));
			setChoice(saved);
			if (saved === "yes") startTracking(tracking);
		});
		return () => { active = false; };
	}, [tracking]);

	if (!tracking || !choice) return null;
	const tools = [tracking.ga4 && "Google Analytics", tracking.metaPixel && "Meta Pixel"].filter(Boolean).join(" + ");

	function decide(next: "yes" | "no") {
		saveChoice(storageKey(tracking!), next);
		setChoice(next);
		if (next === "yes") return startTracking(tracking!);
	}

	function reopen() {
		const wasAccepted = choice === "yes";
		saveChoice(storageKey(tracking!), "ask");
		if (!wasAccepted) return setChoice("ask");
		// Loaded scripts cannot be unloaded: stop them, forget their cookies and start the page again.
		stopTracking(tracking!);
		window.location.reload();
	}

	if (choice !== "ask") {
		return <button type="button" onClick={reopen} className="fixed bottom-2 left-2 z-[60] rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-600 shadow-sm">{t("tracking.preferences")}</button>;
	}
	return (
		<div role="region" aria-label={t("tracking.preferences")} className="fixed inset-x-2 bottom-2 z-[60] mx-auto max-w-lg space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 text-sm text-neutral-700 shadow-2xl">
			<p>{t("tracking.question", { tools })}</p>
			<div className="grid grid-cols-2 gap-2">
				<button type="button" onClick={() => decide("no")} className="rounded-lg border border-neutral-300 px-3 py-2 font-semibold text-neutral-800">{t("tracking.refuse")}</button>
				<button type="button" onClick={() => decide("yes")} className="rounded-lg border border-neutral-300 px-3 py-2 font-semibold text-neutral-800">{t("tracking.accept")}</button>
			</div>
		</div>
	);
}
