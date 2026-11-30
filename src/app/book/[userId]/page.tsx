"use client";

import { BookingLandingView } from "@/components/booking/landing-page";
import { TrackingConsent } from "@/components/booking/tracking-consent";
import type { BookingTracking } from "@/lib/booking/tracking-types";
import type { BookingLandingPage } from "@/lib/booking/landing-types";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Clock3, MapPin } from "@/components/icons";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelector } from "@/components/language-selector";
import { useBranding } from "@/components/branding-provider";
import { RouteLoadingBar } from "@/components/route-loading-bar";
import type { PublicBookingEvent } from "./types";
import { useEmbed } from "./use-embed";
import { BookingListSkeleton } from "./booking-list-skeleton";

export default function PublicBookingListPage() {
	const { t } = useLanguage();
	const branding = useBranding();
	const params = useParams();
	const userId = typeof params.userId === "string" ? params.userId : undefined;
	const username = typeof params.username === "string" ? params.username : undefined;
	const query = username ? `username=${encodeURIComponent(username)}` : `userId=${encodeURIComponent(userId ?? "")}`;
	const { embedded, ref } = useEmbed();
	const [page, setPage] = useState<BookingLandingPage | null>(null);
	const [name, setName] = useState("");
	const [events, setEvents] = useState<PublicBookingEvent[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [tracking, setTracking] = useState<BookingTracking | null>(null);
	useEffect(() => {
		let active = true;
		void fetch(`/api/public/booking?${query}`).then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ name: string; events: PublicBookingEvent[]; page?: BookingLandingPage | null; tracking?: BookingTracking | null }>;
		}).then((data) => { if (active) { setName(data.name); setEvents(data.events); setPage(data.page ?? null); if (!embedded) setTracking(data.tracking ?? null); } }).catch(() => { if (active) setError(t("public.listUnavailable")); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [embedded, query, t]);
	if (page && !loading && !error) return <main ref={ref} style={{ backgroundColor: page.appearance === "dark" ? "#111827" : "#ffffff" }} className={embedded ? "" : "min-h-dvh"}>
		<BookingLandingView fillViewport={!embedded} page={page} events={username ? events : events.map(event => ({ ...event, slug: event.id }))} basePath={username ? `/${embedded ? "embed" : "c"}/${encodeURIComponent(username)}` : `/book/${encodeURIComponent(userId ?? "")}`} />
		<footer style={{ color: page.appearance === "dark" ? "#d1d5db" : "#4b5563" }} className="flex flex-wrap items-center justify-center gap-5 px-5 py-8 text-sm"><span className="flex items-center gap-2">{t("public.poweredBy")}<img src={branding.iconUrl} width={20} height={20} alt="" />{branding.appName}</span>{!embedded && <div className="w-44"><LanguageSelector /></div>}</footer>
		<TrackingConsent tracking={tracking} />
	</main>;
	return <main ref={ref} className={`${embedded ? "" : "min-h-dvh "}page-transition-enter flex flex-col bg-white p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] lg:pt-[max(3rem,env(safe-area-inset-top))] text-neutral-900`}>
		{loading && <RouteLoadingBar />}
		<div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
			<div className="mb-8 flex flex-col items-center text-center">
				{name && <span aria-hidden="true" className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-2xl font-semibold text-white">{name.trim().charAt(0).toUpperCase()}</span>}
				<h1 className="break-words text-2xl font-semibold md:text-3xl">{name ? t("public.bookMeetingWith", { name }) : t("public.bookMeeting")}</h1>
				<p className="mt-2 text-sm text-neutral-500">{t("public.chooseMeeting")}</p>
			</div>
			{loading ? <BookingListSkeleton /> : error ? <p className="rounded-2xl border border-neutral-200 p-6 text-sm text-neutral-600">{error}</p> : events.length === 0 ? <p className="rounded-2xl border border-neutral-200 p-6 text-center text-sm text-neutral-600">{t("public.noMeetings")}</p> : <div className="page-transition-enter space-y-3">
				{events.map((event) => <Link key={event.id} href={username ? `/${embedded ? "embed" : "c"}/${username}/${event.slug}` : `/book/${userId}/${event.id}`} className="group flex items-center gap-4 rounded-2xl border border-neutral-200 p-5 transition-colors hover:border-neutral-300">
					<div className="min-w-0 flex-1">
						<h2 className="flex items-center gap-3 font-semibold"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: normalizeCalendarColor(event.color) }} /><span className="min-w-0 break-words">{event.name}</span></h2>
						{event.description && <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm text-neutral-600">{event.description}</p>}
						<p className="mt-3 flex flex-wrap gap-2 text-sm text-neutral-700">
							<span className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1"><Clock3 className="h-4 w-4" />{t("public.minutesLong", { count: event.durationMinutes })}</span>
							{event.location && <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1"><MapPin className="h-4 w-4 shrink-0" /><span className="break-all">{event.location}</span></span>}
						</p>
					</div>
					<ArrowRight className="h-5 w-5 shrink-0 text-neutral-400 group-hover:text-neutral-900" />
				</Link>)}
			</div>}
			<footer className="mt-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-3 pt-10 text-sm text-neutral-600">
				<span className="flex min-w-0 items-center gap-2">{t("public.poweredBy")}<img src={branding.iconUrl} width={20} height={20} alt="" /><span className="truncate font-semibold text-neutral-800">{branding.appName}</span></span>
				{!embedded && <div className="w-44"><LanguageSelector /></div>}
			</footer>
		</div>
		<TrackingConsent tracking={tracking} />
	</main>;
}
