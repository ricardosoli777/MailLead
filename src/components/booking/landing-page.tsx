"use client";
import { ArrowRight, Check, Clock3, MapPin } from "@/components/icons";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { landingButtonText } from "@/lib/booking/landing-utils";
import type { BookingLandingPage } from "@/lib/booking/landing-types";
import type { LandingMeeting } from "@/lib/booking/landing-view-types";

/** The editor preview and public page render exactly the same sections. */
export function BookingLandingView({ page, events, basePath, preview = false, fillViewport = true }: { page: BookingLandingPage; events: LandingMeeting[]; basePath: string; preview?: boolean; fillViewport?: boolean }) {
	const dark = page.appearance === "dark";
	const palette = dark ? { background: "#111827", foreground: "#f9fafb", muted: "#d1d5db", card: "#1f2937", border: "#4b5563" } : { background: "#ffffff", foreground: "#111827", muted: "#4b5563", card: "#f9fafb", border: "#d1d5db" };
	const visible = page.meetingIds === null ? events : events.filter(event => page.meetingIds!.includes(event.id));
	return <div style={{ backgroundColor: palette.background, color: palette.foreground, colorScheme: dark ? "dark" : "light" }} className={`${fillViewport ? "min-h-dvh " : ""}w-full min-w-0 break-words`}>
		<a href="#meeting-options" className="sr-only focus:not-sr-only focus:block focus:p-4">Ir para os horários de agendamento</a>
		{page.sections.filter(section => section.enabled).map(section => {
			if (section.type === "hero") return <section key={section.id} aria-labelledby={`landing-${section.id}`} className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-2 lg:items-center">
				<div className={section.imageUrl ? "" : "lg:col-span-2 lg:mx-auto lg:max-w-3xl lg:text-center"}><h1 id={`landing-${section.id}`} className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">{section.title}</h1>{section.body && <p style={{ color: palette.muted }} className="mt-5 whitespace-pre-wrap text-base leading-relaxed sm:text-lg">{section.body}</p>}<a href="#meeting-options" style={{ backgroundColor: page.accent, color: landingButtonText(page.accent) }} className="mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 font-semibold outline-offset-4 focus-visible:outline-2">{page.ctaLabel}<ArrowRight aria-hidden="true" className="h-5 w-5" /></a></div>
				{section.imageUrl && <img src={section.imageUrl} alt={section.imageAlt} referrerPolicy="no-referrer" className="aspect-[4/3] w-full rounded-3xl object-cover" />}
			</section>;
			return <section key={section.id} id={section.type === "meetings" ? "meeting-options" : undefined} aria-labelledby={`landing-${section.id}`} style={{ borderColor: palette.border }} className="mx-auto w-full max-w-6xl scroll-mt-5 border-t px-5 py-10 sm:px-8 md:py-14">
				<h2 id={`landing-${section.id}`} className="text-2xl font-semibold tracking-tight sm:text-3xl">{section.title || (section.type === "meetings" ? "Agendamentos" : "Saiba mais")}</h2>
				{section.body && <p style={{ color: palette.muted }} className="mt-4 max-w-3xl whitespace-pre-wrap leading-relaxed">{section.body}</p>}
				{section.type === "benefits" && <ul className="mt-6 grid gap-4 md:grid-cols-2">{section.items.map((item, i) => <li key={i} style={{ backgroundColor: palette.card, borderColor: palette.border }} className="rounded-2xl border p-5"><div className="flex items-start gap-3"><Check aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" /><div><h3 className="font-semibold">{item.title}</h3><p style={{ color: palette.muted }} className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p></div></div></li>)}</ul>}
				{section.type === "faq" && <div className="mt-6 space-y-3">{section.items.map((item, i) => <details key={i} style={{ backgroundColor: palette.card, borderColor: palette.border }} className="rounded-xl border p-4"><summary className="cursor-pointer font-medium outline-offset-4 focus-visible:outline-2">{item.title}</summary><p style={{ color: palette.muted }} className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p></details>)}</div>}
				{section.type === "meetings" && <div className="mt-6 grid gap-4 md:grid-cols-2">{!visible.length && <p style={{ color: palette.muted }}>Nenhum horário de agendamento publicado no momento.</p>}{visible.map(event => <a key={event.id} href={preview ? undefined : `${basePath}/${encodeURIComponent(event.slug || event.id)}`} aria-disabled={preview || undefined} style={{ backgroundColor: palette.card, borderColor: palette.border }} className="flex min-w-0 flex-col rounded-2xl border p-5 outline-offset-4 focus-visible:outline-2"><h3 className="flex items-start gap-2 text-lg font-semibold"><span aria-hidden="true" style={{ backgroundColor: normalizeCalendarColor(event.color) }} className="mt-2 h-3 w-3 shrink-0 rounded-full" />{event.name}</h3>{event.description && <p style={{ color: palette.muted }} className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm">{event.description}</p>}<div style={{ color: palette.muted }} className="mt-4 flex flex-wrap gap-3 text-sm"><span className="inline-flex items-center gap-1"><Clock3 aria-hidden="true" className="h-4 w-4" />{event.durationMinutes} min</span>{event.location && <span className="inline-flex min-w-0 items-center gap-1"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="break-all">{event.location}</span></span>}</div><span className="mt-5 inline-flex items-center gap-2 font-semibold">{page.ctaLabel}<ArrowRight aria-hidden="true" className="h-4 w-4" /></span></a>)}</div>}
			</section>;
		})}
	</div>;
}
