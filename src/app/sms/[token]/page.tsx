"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { LanguageSelector } from "@/components/language-selector";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";

type State = "loading" | "ask" | "done" | "missing" | "failed";

export default function StopSmsPage() {
	const { token } = useParams<{ token: string }>();
	const { t } = useLanguage();
	const [state, setState] = useState<State>("loading");
	const endpoint = `/api/public/sms/${encodeURIComponent(token)}`;

	useEffect(() => {
		let active = true;
		void fetch(endpoint, { cache: "no-store" })
			.then((response) => { if (active) setState(response.ok ? "ask" : "missing"); })
			.catch(() => { if (active) setState("failed"); });
		return () => { active = false; };
	}, [endpoint]);

	function stop() {
		setState("loading");
		void fetch(endpoint, { method: "POST" })
			.then((response) => setState(response.ok ? "done" : "failed"))
			.catch(() => setState("failed"));
	}

	return (
		<main className="min-h-dvh bg-neutral-50 px-4 py-8">
			<div className="mx-auto max-w-md space-y-4">
				<div className="flex justify-end"><LanguageSelector /></div>
				<div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-700">
					<h1 className="text-lg font-semibold text-neutral-900">{t("sms.stopTitle")}</h1>
					{(state === "ask" || state === "failed") && <>
						<p>{t("sms.stopHint")}</p>
						<Button type="button" onClick={stop}>{t("sms.stopButton")}</Button>
					</>}
					{state === "done" && <p role="status">{t("sms.stopped")}</p>}
					{state === "missing" && <p role="alert">{t("sms.stopMissing")}</p>}
					{state === "failed" && <p role="alert" className="text-red-600">{t("sms.failed")}</p>}
				</div>
			</div>
		</main>
	);
}
