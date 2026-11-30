"use client";

/** The browser side. Nothing here contacts Google or Meta until `startTracking` is called after consent. */
import type { BookingTracking } from "./tracking-types";

type Tracker = ((...args: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...args: unknown[]) => void; push?: unknown; loaded?: boolean; version?: string; disablePushState?: boolean };
type TrackingWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; fbq?: Tracker; _fbq?: Tracker };

const addScript = (src: string) => {
	const script = document.createElement("script");
	script.async = true;
	script.src = src;
	document.head.appendChild(script);
};

export function startTracking({ ga4, metaPixel }: BookingTracking) {
	const page = window as TrackingWindow;
	if (ga4 && !page.gtag) {
		const layer = (page.dataLayer ??= []);
		// Google's loader reads the `arguments` object itself, not an array.
		// eslint-disable-next-line prefer-rest-params
		page.gtag = function () { layer.push(arguments); };
		page.gtag("js", new Date());
		page.gtag("config", ga4, { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: window.location.hostname });
		addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
	}
	if (metaPixel && !page.fbq) {
		const fbq: Tracker = (...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue!.push(args); };
		Object.assign(fbq, { queue: [], push: fbq, loaded: true, version: "2.0", disablePushState: true });
		page.fbq = page._fbq = fbq;
		// No automatic reading of buttons and form fields: only what is sent below.
		fbq("set", "autoConfig", false, metaPixel);
		fbq("init", metaPixel);
		addScript("https://connect.facebook.net/en_US/fbevents.js");
	}
	page.fbq?.("track", "PageView");
}

/** A booking happened. Does nothing without consent, and says whether anything was sent. */
export function trackBooking(): boolean {
	const page = window as TrackingWindow;
	page.gtag?.("event", "generate_lead");
	page.fbq?.("track", "Schedule");
	return !!(page.gtag || page.fbq);
}

/** Stops the trackers and removes their cookies; the caller reloads so the scripts are gone too. */
export function stopTracking({ ga4 }: BookingTracking) {
	const page = window as unknown as TrackingWindow & Record<string, unknown>;
	if (ga4) page[`ga-disable-${ga4}`] = true;
	page.fbq?.("consent", "revoke");
	const parts = window.location.hostname.split(".");
	const domains = ["", ...parts.slice(0, -1).map((_, index) => `; domain=.${parts.slice(index).join(".")}`)];
	for (const name of document.cookie.split(";").map((cookie) => cookie.split("=")[0].trim())) {
		if (!/^(?:_ga(?:_.+)?|_gid|_fbp|_fbc)$/.test(name)) continue;
		for (const domain of domains) document.cookie = `${name}=; path=/; max-age=0${domain}`;
	}
}
