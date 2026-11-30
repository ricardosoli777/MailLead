import type { BookingTracking } from "./tracking-types";

const GA4 = /^G-[A-Z0-9]{6,14}$/;
const PIXEL = /^\d{6,20}$/;
const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Null when something typed is not an identifier. Empty fields mean "off". */
export function readTracking(input: unknown): BookingTracking | null {
	const body = (input ?? {}) as Record<string, unknown>;
	const ga4 = clean(body.ga4).toUpperCase();
	const metaPixel = clean(body.metaPixel);
	return (!ga4 || GA4.test(ga4)) && (!metaPixel || PIXEL.test(metaPixel)) ? { ga4, metaPixel } : null;
}

/**
 * Trackers report the page address. Only addresses carrying nothing but the chosen time or campaign tags are
 * reported: an invite link ("convite") is a key to a private booking type.
 */
export function safeToTrack(search: string): boolean {
	return [...new URLSearchParams(search).keys()].every((key) => /^(?:date|slot|timeZone|duracao|utm_[a-z_]+|fbclid|gclid)$/.test(key));
}
