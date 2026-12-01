"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Check, Copy, ExternalLink } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth/client";
import type { BookingHome } from "@/lib/booking/home-types";

const card = "rounded-2xl border border-neutral-200 p-5";

export default function CalendarHomePage() {
	const { t, locale } = useLanguage();
	const [data, setData] = useState<BookingHome | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/home")
			.then(async (response) => {
				if (!response.ok) throw new Error(String(response.status));
				const body = (await response.json()) as BookingHome;
				if (active) setData(body);
			})
			.catch(() => { if (active) setFailed(true); });
		return () => { active = false; };
	}, []);

	if (failed) return <p role="alert" className="p-6 text-sm text-red-600">{t("calendar.home.failed")}</p>;
	if (!data) return <p role="status" className="p-6 text-sm text-neutral-500">{t("calendar.home.loading")}</p>;

	const link = data.username ? `${window.location.origin}/c/${data.username}` : "";
	const steps = [
		{ done: data.types > 0, label: t("calendar.home.stepCreate") },
		{ done: data.activeTypes > 0, label: t("calendar.home.stepActivate") },
		{ done: data.received30Days > 0, label: t("calendar.home.stepShare") },
	];

	async function copy() {
		try { await navigator.clipboard.writeText(link); toast.success(t("booking.linkCopied")); }
		catch { toast.error(t("booking.copyFailed")); }
	}

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-4xl space-y-4">
				<div className="grid grid-cols-3 gap-2 sm:gap-4">
					{([
						[t("calendar.home.next7"), data.next7Days],
						[t("calendar.home.received30"), data.received30Days],
						[t("calendar.home.activeTypes"), data.activeTypes],
					] as const).map(([label, value]) => (
						<div key={label} className="flex min-w-0 flex-col justify-between rounded-2xl border border-neutral-200 p-3 sm:p-5">
							<p className="text-xs leading-snug text-neutral-500 sm:text-sm">{label}</p>
							<p className="mt-2 text-2xl font-semibold text-neutral-900 sm:mt-1 sm:text-3xl">{value}</p>
						</div>
					))}
				</div>

				{link && (
					<section className={card}>
						<h2 className="text-base font-semibold text-neutral-900">{t("calendar.home.link")}</h2>
						<p className="mt-1 break-all text-sm text-neutral-600">{link}</p>
						<div className="mt-3 flex flex-wrap gap-2">
							<Button type="button" size="sm" onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" />{t("booking.copyLink")}</Button>
							<Button asChild size="sm" variant="outline"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />{t("calendar.menu.bookingPage")}</a></Button>
						</div>
					</section>
				)}

				<section className={card}>
					<div className="flex items-center justify-between gap-2">
						<h2 className="text-base font-semibold text-neutral-900">{t("calendar.home.upcoming")}</h2>
						<Link href="/calendar" className="text-sm font-medium text-blue-700">{t("calendar.calendar")}</Link>
					</div>
					{data.upcoming.length === 0 ? <p className="mt-2 text-sm text-neutral-500">{t("calendar.home.none")}</p> : (
						<ul className="mt-2 divide-y divide-neutral-100">
							{data.upcoming.map((booking) => (
								<li key={booking.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
									<span className="min-w-0 truncate text-neutral-900">{booking.title}</span>
									<time dateTime={booking.startsAt} className="text-neutral-500">{new Date(booking.startsAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</time>
								</li>
							))}
						</ul>
					)}
				</section>

				{steps.some((step) => !step.done) && (
					<section className={card}>
						<h2 className="text-base font-semibold text-neutral-900">{t("calendar.home.setup")}</h2>
						<ul className="mt-2 space-y-2">
							{steps.map((step) => (
								<li key={step.label} className="flex items-center gap-2 text-sm">
									<span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${step.done ? "border-green-600 text-green-700" : "border-neutral-300"}`}>{step.done && <Check className="h-3 w-3" />}</span>
									<span className={step.done ? "text-neutral-500 line-through" : "text-neutral-900"}>{step.label}</span>
								</li>
							))}
						</ul>
						<Button asChild size="sm" variant="outline" className="mt-3"><Link href="/booking">{t("calendar.menu.bookingTypes")}</Link></Button>
					</section>
				)}
			</div>
		</div>
	);
}
