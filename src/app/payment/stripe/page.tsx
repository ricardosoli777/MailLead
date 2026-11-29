"use client";

import { useLanguage } from "@/components/language-provider";

/** No query parameter or return from Checkout confirms a booking. The webhook is the authority. */
export default function StripeReturnPage() {
	const { t } = useLanguage();
	return <main className="mx-auto max-w-lg space-y-4 px-5 py-16"><h1 className="text-2xl font-semibold">{t("payments.returnTitle")}</h1><p className="text-neutral-600">{t("payments.returnBody")}</p></main>;
}
