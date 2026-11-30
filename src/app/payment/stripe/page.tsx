"use client";

import { useLanguage } from "@/components/language-provider";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** No query parameter or return from Checkout confirms a booking. The webhook is the authority. */
export default function StripeReturnPage() {
	const { t } = useLanguage();
	const [status, setStatus] = useState("");
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		const query = new URLSearchParams(window.location.search);
		const session = query.get("session_id");
		if (!session || query.get("result") !== "success") return;
		let active = true, timer: ReturnType<typeof setTimeout> | undefined, count = 0;
		async function check() {
			try {
				const response = await fetch(`/api/public/booking/payment-status?session_id=${encodeURIComponent(session!)}`, { cache: "no-store" });
				if (!response.ok) throw new Error();
				const result = await response.json() as { status: string; thankYouUrl?: string };
				if (!active) return;
				setStatus(result.status);
				if (result.status === "paid") {
					if (result.thankYouUrl) { const url = new URL(result.thankYouUrl); if (["https:", "http:"].includes(url.protocol)) window.location.assign(url.href); }
					return;
				}
				if (result.status === "unavailable") return;
			} catch { if (active) setStatus("retry"); }
			if (active && ++count < 30) timer = setTimeout(() => void check(), 10_000);
		}
		void check();
		return () => { active = false; if (timer) clearTimeout(timer); };
	}, [attempt]);
	return <main className="mx-auto max-w-lg space-y-4 px-5 py-16"><h1 className="text-2xl font-semibold">{t("payments.returnTitle")}</h1><p className="text-neutral-600">{status === "paid" ? "Pagamento confirmado. Sua reserva está confirmada." : status === "awaitingApproval" ? "Pagamento recebido. A reserva aguarda aprovação do responsável." : status === "unavailable" ? "Não foi possível confirmar esta reserva. Entre em contato com o responsável antes de tentar pagar novamente." : t("payments.returnBody")}</p>{status && status !== "paid" && <Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Verificar novamente</Button>}</main>;
}
