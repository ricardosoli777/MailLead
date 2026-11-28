"use client";

import { useLanguage } from "@/components/language-provider";

export function BookingDetailSkeleton() {
	const { t } = useLanguage();
	return <div role="status" aria-label={t("public.loadingAvailability")} className="grid flex-1 content-center items-center gap-8 py-6 motion-safe:animate-pulse lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-12">
		<span className="sr-only">{t("public.loadingAvailabilityEllipsis")}</span>
		<div className="space-y-5">
			<div className="h-11 w-11 rounded-full bg-neutral-200" />
			<div className="h-7 w-2/3 rounded bg-neutral-200" />
			<div className="h-4 w-full rounded bg-neutral-100" />
			<div className="h-4 w-4/5 rounded bg-neutral-100" />
		</div>
		<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
			<div className="grid grid-cols-7 gap-1 rounded-2xl border border-neutral-200 p-4">
				{Array.from({ length: 35 }, (_, index) => <div key={index} className="aspect-square rounded-xl bg-neutral-100" />)}
			</div>
			<div className="space-y-2 rounded-2xl border border-neutral-200 p-4">
				{[0, 1, 2, 3, 4].map((item) => <div key={item} className="h-11 rounded-xl bg-neutral-100" />)}
			</div>
		</div>
	</div>;
}
