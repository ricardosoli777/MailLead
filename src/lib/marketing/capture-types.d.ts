import type { FormAnswers, FormField } from "@/lib/forms/types";

export type { FormAnswers, FormField };

export type CaptureForm = { id: string; name: string; listId: string; tags: string[]; consentText: string; doubleOptIn: boolean; fields: FormField[]; button: string; whatsappText: string; whatsappAnyCountry?: boolean };

export type CaptureHook = { id: string; name: string; listId: string; tags: string[]; consentText: string; secret: string };

export type CaptureKey = { id: string; name: string; createdAt: number; lastUsedAt: number | null };

/** What a pending sign-up without a capture form subscribes to once confirmed. `name` is the recorded origin. */
export type PendingContext = { name: string; listId: string; tags: string[]; consentText: string; whatsappText?: string };

export type PendingRequest = { formId: string; email: string; name: string; fields?: Record<string, string>; phone?: string; context?: PendingContext };

export type SubmitResult = { ok: true; confirm: boolean } | { ok: false; error: string };
