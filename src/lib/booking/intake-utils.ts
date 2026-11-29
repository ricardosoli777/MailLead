import { DEFAULT_WHATSAPP_CONSENT, readFields } from "../forms/fields";
import type { BookingIntake } from "./intake-types";

export const DEFAULT_INTAKE: BookingIntake = { fields: [], whatsapp: { enabled: false, text: DEFAULT_WHATSAPP_CONSENT, anyCountry: false } };

export function readIntake(input: unknown): BookingIntake {
	const value = (input ?? {}) as { fields?: unknown; whatsapp?: { enabled?: unknown; text?: unknown; anyCountry?: unknown } };
	const text = typeof value.whatsapp?.text === "string" ? value.whatsapp.text.trim().slice(0, 300) : "";
	return {
		fields: readFields(value.fields),
		whatsapp: { enabled: value.whatsapp?.enabled === true, text: text || DEFAULT_WHATSAPP_CONSENT, anyCountry: value.whatsapp?.anyCountry === true },
	};
}
