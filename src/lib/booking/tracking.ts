/** Analytics identifiers of an owner's booking pages, kept in booking_rules. */
import type { getDb } from "@/db";
import { readValues, writeValue } from "./rules";
import type { BookingTracking } from "./tracking-types";
import { readTracking } from "./tracking-utils";

type Db = ReturnType<typeof getDb>;
const trackingKey = (userId: string) => `tracking:${userId}`;

export async function getTracking(db: Db, userId: string): Promise<BookingTracking> {
	return readTracking((await readValues(db, [trackingKey(userId)])).get(trackingKey(userId))) ?? { ga4: "", metaPixel: "" };
}

export const saveTracking = (db: Db, userId: string, tracking: BookingTracking) => writeValue(db, trackingKey(userId), userId, tracking);

/**
 * What a visitor's page is told. Nothing for a browser signed in here: third-party scripts must never run
 * where they could act with an account of this application.
 */
export async function publicTracking(db: Db, userId: string, request: Request): Promise<BookingTracking | null> {
	if (/(?:^|;\s*)ep_session[^=]*=/.test(request.headers.get("cookie") ?? "")) return null;
	const tracking = await getTracking(db, userId);
	return tracking.ga4 || tracking.metaPixel ? tracking : null;
}
