"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Globe2, List, MapPin, UserRound, X } from "@/components/icons";
import clsx from "clsx";
import { DialogFrame } from "@/components/dialog-frame";
import { normalizeCalendarColor } from "@/lib/calendar/colors";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelector } from "@/components/language-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useBranding } from "@/components/branding-provider";
import { RouteLoadingBar } from "@/components/route-loading-bar";
import { TurnstileField } from "@/components/auth/turnstile";
import { formatUserDate, getUserTimeZone } from "@/lib/time/utils";
import type { BookingSlot, PageOptions, PublicBookingEvent } from "../types";
import { bookingTimeZones, calendarDays, formatCalendarDate, localDateForSlot, moveMonth, readBookingPageSelection, submitPublicBooking, writeBookingPageSelection } from "./utils";
import { BookingDetailSkeleton } from "./booking-detail-skeleton";
import { useEmbed } from "../use-embed";
import { TrackingConsent } from "@/components/booking/tracking-consent";
import { trackBooking } from "@/lib/booking/tracking-client";
import type { BookingTracking } from "@/lib/booking/tracking-types";
import { Select } from "@/components/ui/select";
import { FormFields, PhoneInput } from "@/components/forms/form-fields";
import type { BookingIntake } from "@/lib/booking/intake-types";
import { fullNameField } from "@/lib/forms/fields";
import type { FormAnswers } from "@/lib/forms/types";

export default function PublicBookingEventPage() {
	const { t } = useLanguage();
	const branding = useBranding();
	const { embedded, ref } = useEmbed();
	const params = useParams();
	const userId = typeof params.userId === "string" ? params.userId : undefined;
	const eventId = typeof params.eventId === "string" ? params.eventId : undefined;
	const username = typeof params.username === "string" ? params.username : undefined;
	const slug = typeof params.slug === "string" ? params.slug : undefined;
	const identifier = slug ?? eventId ?? "";
	// A single-use link carries its code in the address.
	const [invite] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("convite")));
	const query = new URLSearchParams({ ...(username ? { username } : {}), ...(invite ? { convite: invite } : {}) }).toString();
	const endpoint = `/api/public/booking/${encodeURIComponent(identifier)}${query ? `?${query}` : ""}`;
	const [event, setEvent] = useState<PublicBookingEvent | null>(null);
	const [hostName, setHostName] = useState("");
	const [notice, setNotice] = useState<string | null>(null);
	const [siteKey, setSiteKey] = useState<string | null>(null);
	const [attempt, setAttempt] = useState(0);
	const [askedToConfirm, setAskedToConfirm] = useState(false);
	const [slots, setSlots] = useState<BookingSlot[]>([]);
	// Shown as booked and never selectable.
	const [booked, setBooked] = useState<BookingSlot[]>([]);
	const [timeZone, setTimeZone] = useState("UTC");
	const [month, setMonth] = useState("");
	const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [guestEmails, setGuestEmails] = useState("");
	const [showGuests, setShowGuests] = useState(false);
	const [notes, setNotes] = useState("");
	const [intake, setIntake] = useState<BookingIntake | null>(null);
	const [answers, setAnswers] = useState<FormAnswers>({});
	const [whatsapp, setWhatsapp] = useState("");
	const [wantsSms, setWantsSms] = useState(false);
	const [smsPhone, setSmsPhone] = useState("");
	const fullName = fullNameField(intake?.fields ?? []);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [done, setDone] = useState(false);
	const [tracking, setTracking] = useState<BookingTracking | null>(null);
	const [thankYou, setThankYou] = useState("");
	const [checkoutUrl, setCheckoutUrl] = useState("");
	const [error, setError] = useState("");
	const [listView, setListView] = useState(false);
	const [options, setOptions] = useState<PageOptions>({ verifyEmail: false, waitlist: false, approval: false, durations: [], durationMinutes: 0, locations: [], guests: true });
	const [pickedDuration, setPickedDuration] = useState(0);
	const [place, setPlace] = useState("");
	const [code, setCode] = useState("");
	const [codeSent, setCodeSent] = useState(false);
	const [codeBusy, setCodeBusy] = useState(false);
	const [pending, setPending] = useState(false);
	const [waiting, setWaiting] = useState<"" | "open" | "done">("");
	const [waitName, setWaitName] = useState("");
	const [waitEmail, setWaitEmail] = useState("");
	const [waitError, setWaitError] = useState("");
	const sideEndpoint = (path: string) => endpoint.replace(/(\?|$)/, `/${path}$1`);
	const accent = normalizeCalendarColor(event?.color);
	const duration = pickedDuration || options.durationMinutes || event?.durationMinutes || 0;
	const shownPlace = place || options.locations[0] || event?.location || "";
	const slotsByDate = useMemo(() => {
		const grouped = new Map<string, BookingSlot[]>();
		for (const slot of slots) {
			const date = localDateForSlot(slot, timeZone);
			grouped.set(date, [...(grouped.get(date) ?? []), slot]);
		}
		return grouped;
	}, [slots, timeZone]);
	const availableDates = [...slotsByDate.keys()].sort();
	const todayDate = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, timeZone);
	const visibleMonth = month || localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, timeZone).slice(0, 7);
	const firstMonth = todayDate.slice(0, 7);
	const lastDate = availableDates.at(-1) ?? "";
	const lastMonth = lastDate.slice(0, 7) || undefined;
	const offeredWeekdays: number[] = Array.isArray(event?.weekdays) ? event.weekdays : [];
	// A day the type normally offers, inside the open period, with nothing left: marked, unlike a weekend off.
	const isClosed = (date: string) => date > todayDate && date < lastDate && !slotsByDate.has(date) && offeredWeekdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay());
	const timeZones = useMemo(() => event ? bookingTimeZones(event.timeZone, timeZone) : [], [event, timeZone]);

	useEffect(() => {
		function restoreSelection() {
			const selection = readBookingPageSelection(window.location.search);
			const zone = selection.timeZone ?? getUserTimeZone();
			const viewerToday = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, zone);
			const slot = slots.find((item) => item.startsAt === selection.slotStartsAt) ?? null;
			// With no date in the address, open on the first day that has a time.
			const date = slot ? localDateForSlot(slot, zone) : selection.date ?? (slots[0] ? localDateForSlot(slots[0], zone) : viewerToday);
			setTimeZone(zone);
			setSelectedDate(date);
			setSelectedSlot(slot);
			setMonth(date.slice(0, 7));
			// Nothing is written while loading, or today would be kept before the times arrive.
			if (!loading) {
				if (selection.date !== date || (new URLSearchParams(window.location.search).has("slot") && !slot) || !selection.timeZone) writeBookingPageSelection(date, slot?.startsAt ?? null, zone, true);
			}
		}
		restoreSelection();
		window.addEventListener("popstate", restoreSelection);
		return () => window.removeEventListener("popstate", restoreSelection);
	}, [slots, loading]);

	const slotsEndpoint = pickedDuration ? `${endpoint}${endpoint.includes("?") ? "&" : "?"}duracao=${pickedDuration}` : endpoint;

	useEffect(() => {
		let active = true;
		void fetch(slotsEndpoint).then(async (response) => {
			if (!response.ok) throw new Error();
			return response.json() as Promise<{ event: PublicBookingEvent; hostName: string; slots: BookingSlot[]; booked?: BookingSlot[]; notice: string | null; turnstileSiteKey: string | null; intake?: BookingIntake; options?: PageOptions; tracking?: BookingTracking | null }>;
		}).then((data) => {
			if (!active) return;
			if (userId && data.event.userId !== userId) throw new Error();
			setEvent(data.event);
			setHostName(data.hostName);
			setSlots(data.slots);
			setBooked(data.booked ?? []);
			setIntake(data.intake ?? null);
			setNotice(data.notice);
			setSiteKey(data.turnstileSiteKey);
			if (data.options) setOptions(data.options);
			if (!embedded) setTracking(data.tracking ?? null);
		}).catch(() => { if (active) setError(t("public.unavailable")); }).finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [embedded, slotsEndpoint, userId, t]);

	async function book(turnstileToken?: string) {
		if (!selectedSlot || checkoutUrl) return;
		setSubmitting(true);
		setError("");
		try {
			const result = await submitPublicBooking(endpoint, selectedSlot.startsAt, name, email, guestEmails, notes, turnstileToken, { answers, smsPhone: options.sms && wantsSms ? smsPhone : undefined, whatsapp, whatsappConsent: !!whatsapp.trim(), emailCode: code, durationMinutes: duration, location: place || options.locations[0] || "" });
			if (result.awaitingPayment && result.checkoutUrl) {
				const url = new URL(result.checkoutUrl);
				if (url.origin !== "https://checkout.stripe.com") throw new Error(t("payments.failed"));
				setCheckoutUrl(url.href);
				return;
			}
			const counted = trackBooking();
			if (result.thankYouUrl && !result.pending) {
				const url = new URL(result.thankYouUrl);
				if (["https:", "http:"].includes(url.protocol)) {
					// Loaded inside the frame, most sites refuse to show.
					// Leaving at once would drop the event just sent.
					if (counted) await new Promise((resolve) => setTimeout(resolve, 400));
					if (!embedded) { window.location.assign(url.href); return; }
					setThankYou(url.href);
				}
			}
			setAskedToConfirm(!!result.confirmMarketing);
			setPending(!!result.pending);
			setDone(true);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("public.bookFailed"));
			// A token works once.
			setAttempt((value) => value + 1);
		} finally { setSubmitting(false); }
	}

	async function sendCode() {
		setCodeBusy(true);
		setError("");
		try {
			const response = await fetch(sideEndpoint("code"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
			const data = await response.json().catch(() => ({})) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? t("public.bookFailed"));
			setCodeSent(true);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("public.bookFailed"));
		} finally { setCodeBusy(false); }
	}

	async function joinWaitlist() {
		setWaitError("");
		try {
			const response = await fetch(sideEndpoint("waitlist"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: waitName, email: waitEmail }) });
			const data = await response.json().catch(() => ({})) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? t("public.bookFailed"));
			setWaiting("done");
		} catch (cause) {
			setWaitError(cause instanceof Error ? cause.message : t("public.bookFailed"));
		}
	}

	const closeConfirmation = () => {
		if (submitting) return;
		setCheckoutUrl("");
		setSelectedSlot(null);
		setDone(false);
		setThankYou("");
		setError("");
		writeBookingPageSelection(selectedDate, null, timeZone, true);
	};
	const pickSlot = (date: string, slot: BookingSlot) => {
		setCheckoutUrl("");
		setSelectedDate(date);
		setSelectedSlot(slot);
		setDone(false);
		setError("");
		writeBookingPageSelection(date, slot.startsAt, timeZone);
	};
	const slotButton = (date: string, slot: BookingSlot, className: string) => (
		<button type="button" key={slot.startsAt} onClick={() => pickSlot(date, slot)} className={clsx("rounded-xl border border-neutral-300 bg-white px-4 py-3 text-center text-sm font-medium text-neutral-900 hover:border-blue-600 hover:bg-blue-50", className)}>
			{formatUserDate(slot.startsAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })}
		</button>
	);
	const dayTimes = (date: string, className: string) => [
		...(slotsByDate.get(date) ?? []).map((slot) => ({ slot, taken: false })),
		...booked.filter((slot) => localDateForSlot(slot, timeZone) === date).map((slot) => ({ slot, taken: true })),
	].sort((a, b) => a.slot.startsAt.localeCompare(b.slot.startsAt)).map(({ slot, taken }) => taken
		? <span key={slot.startsAt} className={clsx("cursor-not-allowed rounded-xl border border-red-200 bg-red-50 px-4 py-1.5 text-center text-sm text-red-600", className)}>
			<span className="block line-through">{formatUserDate(slot.startsAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })}</span>
			<span className="block text-[11px] font-medium">{t("public.dayBooked")}</span>
		</span>
		: slotButton(date, slot, className));
	const row = (icon: ReactNode, label: string, value: string) => (
		<p className="flex items-start gap-3 rounded-lg bg-neutral-100 px-3 py-2 text-sm">
			<span className="mt-0.5 shrink-0 text-neutral-500">{icon}</span>
			<span className="min-w-0 break-words"><span className="text-neutral-500">{label}:</span> <span className="text-neutral-900">{value}</span></span>
		</p>
	);
	// Days of the neighbouring months fill the grid, greyed out.
	const monthCells = calendarDays(visibleMonth);
	const firstCell = monthCells.findIndex(Boolean);
	const outsideDay = (index: number) => new Date(Date.UTC(Number(visibleMonth.slice(0, 4)), Number(visibleMonth.slice(5)) - 1, index - firstCell + 1)).getUTCDate();

	// Inside an iframe the height follows the content; the open dialog needs room of its own.
	return <main ref={ref} className={clsx(!embedded && "min-h-dvh", embedded && selectedSlot && "min-h-[60rem]", "page-transition-enter flex flex-col bg-white pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-neutral-900")}>
		{loading && <RouteLoadingBar />}
		<div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 md:px-8">
			<Link href={username ? `/${embedded ? "embed" : "c"}/${username}` : `/book/${userId}`} className="inline-flex items-center gap-2 self-start text-sm text-neutral-600 hover:text-blue-700"><ArrowLeft className="h-4 w-4" />{t("public.allMeetings")}</Link>
			{loading ? <BookingDetailSkeleton /> : !event ? <p className="mt-6 rounded-2xl border border-neutral-200 p-8 text-sm text-neutral-600">{error}</p> :
				<div className="grid flex-1 content-center items-center gap-8 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-12">
					<section className="min-w-0">
						{hostName && <p className="flex items-center gap-3 text-base text-neutral-800">
							<span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white" style={{ backgroundColor: accent }}>{hostName.trim().charAt(0).toUpperCase()}</span>
							<span className="min-w-0 break-words">{hostName}</span>
						</p>}
						<h1 className="mt-5 break-words text-2xl font-semibold tracking-tight">{event.name}</h1>
						<p className="mt-4 flex flex-wrap gap-2 text-sm text-neutral-700">
							<span className="inline-flex items-center gap-2 rounded-lg bg-neutral-100 px-3 py-1.5"><Clock3 size={16} />{t("public.minutesLong", { count: duration })}</span>
							{event.location && <span className="inline-flex min-w-0 items-center gap-2 rounded-lg bg-neutral-100 px-3 py-1.5"><MapPin size={16} className="shrink-0" /><span className="break-all">{event.location}</span></span>}
						</p>
						{options.durations.length > 1 && <div role="group" aria-label={t("public.duration")} className="mt-4 flex flex-wrap gap-2">
							{options.durations.map((minutes) => <button key={minutes} type="button" aria-pressed={minutes === duration} onClick={() => { setPickedDuration(minutes); setSelectedSlot(null); }} className={clsx("rounded-lg px-3 py-1.5 text-sm font-medium", minutes === duration ? "text-white" : "bg-neutral-100 text-neutral-800 hover:bg-neutral-200")} style={minutes === duration ? { backgroundColor: accent } : undefined}>{t("public.minutesLong", { count: minutes })}</button>)}
						</div>}
						{event.description && <p className="mt-6 whitespace-pre-wrap break-words text-sm leading-6 text-neutral-700">{event.description}</p>}
					</section>

					<div className="min-w-0 space-y-3">
						<div className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3">
							<div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-neutral-700">
								<Globe2 aria-hidden="true" className="h-4 w-4 shrink-0" />
								<Select aria-label={t("public.timeZone")} containerClassName="contents" value={timeZone} onChange={(input) => { const nextToday = localDateForSlot({ startsAt: new Date().toISOString(), endsAt: "", localDate: "", time: "" }, input.target.value); setTimeZone(input.target.value); setSelectedDate(nextToday); setMonth(nextToday.slice(0, 7)); writeBookingPageSelection(nextToday, null, input.target.value); }} className="h-9 w-auto max-w-full px-1 text-sm text-neutral-800">{timeZones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</Select>
							</div>
							<div role="group" className="flex rounded-xl bg-neutral-100 p-1">
								<button type="button" aria-pressed={!listView} aria-label={t("public.calendarView")} title={t("public.calendarView")} onClick={() => setListView(false)} className={clsx("rounded-lg px-2.5 py-1.5", listView ? "text-neutral-600" : "text-white")} style={listView ? undefined : { backgroundColor: accent }}><CalendarDays className="h-4 w-4" /></button>
								<button type="button" aria-pressed={listView} aria-label={t("public.listView")} title={t("public.listView")} onClick={() => setListView(true)} className={clsx("rounded-lg px-2.5 py-1.5", listView ? "text-white" : "text-neutral-600")} style={listView ? { backgroundColor: accent } : undefined}><List className="h-4 w-4" /></button>
							</div>
						</div>

						{slots.length === 0 ? <p className="rounded-2xl border border-neutral-200 p-6 text-sm text-neutral-600">{t("public.noTimes60")}</p> : listView ? (
							<div className="max-h-[60dvh] space-y-5 overflow-y-auto rounded-2xl border border-neutral-200 p-4">
								{availableDates.map((date) => <section key={date}>
									<h2 className="mb-2 text-sm font-semibold">{formatCalendarDate(date, { weekday: "long", month: "long", day: "numeric" })}</h2>
									<div className="flex flex-wrap gap-2">{dayTimes(date, "w-24")}</div>
								</section>)}
							</div>
						) : (
							<div className="grid items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
								<section className="min-w-0 rounded-2xl border border-neutral-200 p-4">
									<div className="flex items-center justify-between gap-3">
										<button type="button" aria-label={t("public.prevMonth")} disabled={!firstMonth || moveMonth(visibleMonth, -1) < firstMonth} onClick={() => setMonth(moveMonth(visibleMonth, -1))} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-30"><ChevronLeft className="h-5 w-5" /></button>
										<h2 className="text-base font-medium first-letter:uppercase">{formatCalendarDate(`${visibleMonth}-01`, { month: "long", year: "numeric" })}</h2>
										<button type="button" aria-label={t("public.nextMonth")} disabled={!lastMonth || moveMonth(visibleMonth, 1) > lastMonth} onClick={() => setMonth(moveMonth(visibleMonth, 1))} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button>
									</div>
									<div className="mt-4 grid grid-cols-7 text-center text-xs uppercase text-neutral-500">{t("public.weekdayHeads").split("|").map((head) => <span key={head}>{head}</span>)}</div>
									<div className="mt-2 grid grid-cols-7 gap-1">
										{monthCells.map((date, index) => {
											if (!date) return <span key={`blank-${index}`} aria-hidden="true" className="flex aspect-square items-center justify-center text-sm text-neutral-300">{outsideDay(index)}</span>;
											const available = slotsByDate.has(date);
											const selected = selectedDate === date;
											const closed = !selected && isClosed(date);
											return <button key={date} type="button" disabled={!available && date !== todayDate} aria-current={date === todayDate ? "date" : undefined} aria-pressed={selected}
												aria-label={`${formatCalendarDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${date === todayDate ? t("public.today") : ""}${available ? t("public.availableTimes", { count: slotsByDate.get(date)?.length }) : t("public.noTimesDay")}${closed ? `, ${t("public.dayBooked")}` : ""}`}
												onClick={() => { setSelectedDate(date); setError(""); writeBookingPageSelection(date, null, timeZone); }}
												className={clsx("flex aspect-square min-w-0 items-center justify-center rounded-xl text-sm", selected ? "font-semibold text-white" : available ? "bg-neutral-100 font-semibold text-neutral-900 hover:bg-neutral-200" : date === todayDate ? "font-bold text-neutral-700" : closed ? "cursor-not-allowed flex-col bg-red-50 text-red-600" : "cursor-not-allowed text-neutral-400")}
												style={selected ? { backgroundColor: accent } : undefined}>{Number(date.slice(-2))}{closed && <span className="max-w-full truncate text-[9px] font-medium leading-tight sm:text-[11px]">{t("public.dayBooked")}</span>}</button>;
										})}
									</div>
								</section>
								<section className="flex min-h-0 min-w-0 flex-col rounded-2xl border border-neutral-200 p-4">
									<h2 className="mb-4 text-center text-sm font-medium">{formatCalendarDate(selectedDate, { weekday: "long", day: "numeric" })}</h2>
									<div className="grid max-h-80 min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto sm:max-h-96 sm:grid-cols-1">
										{(slotsByDate.get(selectedDate) ?? []).length === 0 ? <p className="col-span-2 text-center text-sm text-neutral-500 sm:col-span-1">{t("public.noTimesDate")}</p> : dayTimes(selectedDate, "block w-full")}
									</div>
								</section>
							</div>
						)}
						{options.waitlist && (waiting === "done" ? <p role="status" className="rounded-2xl border border-neutral-200 p-4 text-sm text-neutral-700">{t("public.waitlistDone")}</p>
							: waiting === "open" ? <form onSubmit={(formEvent) => { formEvent.preventDefault(); void joinWaitlist(); }} className="space-y-3 rounded-2xl border border-neutral-200 p-4">
								<p className="text-sm text-neutral-700">{t("public.waitlistHint")}</p>
								<label className="block text-sm font-medium text-neutral-700">{t("public.name")}<Input required value={waitName} onChange={(input) => setWaitName(input.target.value)} maxLength={120} autoComplete="name" className="mt-1" /></label>
								<label className="block text-sm font-medium text-neutral-700">{t("public.email")}<Input required type="email" value={waitEmail} onChange={(input) => setWaitEmail(input.target.value)} maxLength={254} autoComplete="email" className="mt-1" /></label>
								{waitError && <p role="alert" className="text-sm text-red-600">{waitError}</p>}
								<Button type="submit" disabled={!waitName.trim() || !waitEmail.trim()} className="rounded-lg text-white" style={{ backgroundColor: accent }}>{t("public.waitlistJoin")}</Button>
							</form>
							: <button type="button" onClick={() => setWaiting("open")} className="text-sm font-medium text-blue-700 hover:underline">{t("public.waitlistOpen")}</button>)}
					</div>
				</div>}
			<footer className="mt-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-3 pt-6 text-sm text-neutral-600">
				<span className="flex min-w-0 items-center gap-2">{t("public.poweredBy")}<img src={branding.iconUrl} width={20} height={20} alt="" /><span className="truncate font-semibold text-neutral-800">{branding.appName}</span></span>
				{!embedded && <div className="w-44"><LanguageSelector /></div>}
			</footer>
		</div>

		{event && selectedSlot && (
			<div className="dialog-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm" onPointerDown={(press) => { if (press.target === press.currentTarget) closeConfirmation(); }}>
				<DialogFrame label={t("public.confirmTitle")} onClose={closeConfirmation} className="dialog-content my-auto w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
					<div className="flex items-start justify-between gap-3">
						<h2 className="text-lg font-semibold">{done ? t("public.booked") : t("public.confirmTitle")}</h2>
						<button type="button" aria-label={t("public.close")} onClick={closeConfirmation} className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
					</div>
					<p className="mt-2 break-words text-base">{event.name}</p>
					<div className="mt-4 space-y-1.5">
						{hostName && row(<UserRound size={16} />, t("public.with"), hostName)}
						{row(<CalendarDays size={16} />, t("public.when"), formatUserDate(selectedSlot.startsAt, { dateStyle: "full", timeStyle: "short", timeZone }))}
						{row(<Globe2 size={16} />, t("public.timeZone"), timeZone.replaceAll("_", " "))}
						{row(<Clock3 size={16} />, t("public.duration"), t("public.minutesLong", { count: duration }))}
						{shownPlace && row(<MapPin size={16} />, t("public.where"), shownPlace)}
						{selectedSlot.seatsLeft !== undefined && row(<UserRound size={16} />, t("public.seats"), String(selectedSlot.seatsLeft))}
					</div>
					{done ? <div className="mt-5 flex flex-col items-center text-center">
						<div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-700"><Check className="h-6 w-6" /></div>
						{pending && <p className="mb-2 text-sm font-medium text-neutral-800">{t("public.pendingApproval")}</p>}
						<p className="text-sm text-neutral-600">{t(pending ? "public.requestedFor" : "public.scheduledFor", { when: formatUserDate(selectedSlot.startsAt, { dateStyle: "full", timeStyle: "short", timeZone }) })}</p>
						{askedToConfirm && <p className="mt-3 text-sm text-neutral-600">{t("public.confirmNews")}</p>}
						{thankYou && <a href={thankYou} target="_top" rel="noreferrer" className="mt-4 block w-full rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white">{t("public.continue")}</a>}
					</div> : checkoutUrl ? <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4"><p className="text-sm text-neutral-700">{t("payments.publicPrice", { price: new Intl.NumberFormat(undefined, { style: "currency", currency: options.payment?.currency.toUpperCase() ?? "BRL" }).format((options.payment?.amount ?? 0) / 100) })}</p><a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="block rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white">{t("payments.continue")}</a></div> : <form onSubmit={(formEvent) => { formEvent.preventDefault(); void book(String(new FormData(formEvent.currentTarget).get("turnstileToken") ?? "")); }} className="mt-4 space-y-4 border-t border-neutral-200 pt-4">
						<label className="block text-sm font-medium text-neutral-700">{fullName?.label ?? t("public.name")} <span aria-hidden="true">*</span><Input required value={name} onChange={(input) => setName(input.target.value)} maxLength={120} autoComplete="name" className="mt-2" /></label>
						<label className="block text-sm font-medium text-neutral-700">{t("public.email")} <span aria-hidden="true">*</span><Input required type="email" value={email} onChange={(input) => setEmail(input.target.value)} maxLength={254} autoComplete="email" className="mt-2" /></label>
						{options.locations.length > 1 && <label className="block text-sm font-medium text-neutral-700">{t("public.where")}<Select value={shownPlace} onChange={(input) => setPlace(input.target.value)} containerClassName="mt-2 flex w-full" className="w-full">{options.locations.map((value) => <option key={value} value={value}>{value}</option>)}</Select></label>}
						{options.verifyEmail && <div className="space-y-2">
							<Button type="button" variant="outline" disabled={codeBusy || !/^\S+@\S+\.\S+$/.test(email.trim())} onClick={() => void sendCode()} className="rounded-lg">{codeSent ? t("public.resendCode") : t("public.sendCode")}</Button>
							{codeSent && <p className="text-xs text-neutral-500">{t("public.codeSent")}</p>}
							<label className="block text-sm font-medium text-neutral-700">{t("public.code")} <span aria-hidden="true">*</span><Input required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(input) => setCode(input.target.value.replace(/\D/g, ""))} className="mt-2 w-40 tracking-widest" /></label>
						</div>}
						{intake && <FormFields fields={intake.fields} values={answers} onChange={setAnswers} />}
						{options.sms && <div>
							<label className="flex items-start gap-2 text-sm text-neutral-700"><input type="checkbox" className="mt-1" checked={wantsSms} onChange={(input) => setWantsSms(input.target.checked)} /><span>{t("sms.wants")}</span></label>
							{wantsSms && <PhoneInput label={t("sms.phone")} required value={smsPhone} onChange={setSmsPhone} />}
						</div>}
						{intake?.whatsapp.enabled && <div>
							<p className="text-sm font-medium text-neutral-700">{t("formBuilder.whatsappLabel")}</p>
							<PhoneInput label={t("formBuilder.whatsappLabel")} value={whatsapp} onChange={setWhatsapp} />
						</div>}
						{!options.guests ? null : showGuests ? <label className="block text-sm font-medium text-neutral-700">{t("public.guestEmails")} <span className="font-normal text-neutral-500">{t("public.commaSeparated")}</span><Input type="text" value={guestEmails} onChange={(input) => setGuestEmails(input.target.value)} placeholder="guest@example.com" className="mt-2" /></label> : <Button type="button" variant="outline" onClick={() => setShowGuests(true)} className="rounded-lg">{t("public.addGuests")}</Button>}
						<label className="block text-sm font-medium text-neutral-700">{t("public.notes")}<Textarea value={notes} onChange={(input) => setNotes(input.target.value)} maxLength={2000} rows={3} className="mt-2 resize-y" /></label>
						<TurnstileField siteKey={siteKey ?? undefined} action="booking" resetSignal={attempt} />
						{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
						{notice && <p className="text-xs leading-5 text-neutral-500">{notice}</p>}
						{options.payment && <p className="text-sm text-neutral-700">{t("payments.publicPrice", { price: new Intl.NumberFormat(undefined, { style: "currency", currency: options.payment.currency.toUpperCase() }).format(options.payment.amount / 100) })}</p>}
						{checkoutUrl ? <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="block rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white">{t("payments.continue")}</a> : <Button type="submit" disabled={submitting || !name.trim() || !email.trim() || (options.verifyEmail && code.length !== 6)} className="h-11 w-full rounded-lg text-sm font-semibold text-white hover:brightness-110" style={{ backgroundColor: accent }}>{submitting ? t("public.booking") : t(options.payment ? "payments.reservePay" : "public.schedule")}</Button>}
					</form>}
				</DialogFrame>
			</div>
		)}
		<TrackingConsent tracking={tracking} />
	</main>;
}
