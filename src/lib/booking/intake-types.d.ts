import type { FormField, WhatsAppAsk } from "@/lib/forms/types";

/** The questions of one booking type. */
export type BookingIntake = { fields: FormField[]; whatsapp: WhatsAppAsk };
