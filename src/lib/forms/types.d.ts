export type FieldType =
	| "text" | "textarea" | "phone" | "email" | "number" | "money" | "date" | "time" | "url" | "instagram"
	| "select" | "radio" | "checkboxes" | "yesno" | "accept" | "rating" | "country" | "state" | "cpf" | "cnpj" | "cep" | "section"
	| "fullname" | "address";

/** One question the owner added. A field without `type` is a short text. */
export type FormField = {
	key: string;
	label: string;
	required: boolean;
	type?: FieldType;
	options?: string[];
	help?: string;
	/** Phone only: any country code. Without it the number is locked to Brazil (+55). */
	anyCountry?: boolean;
};

/** What a form submits: the field key and what was typed or ticked. */
export type FormAnswers = Record<string, string | string[]>;

/** Whether the form also asks for WhatsApp, with the text the person accepts. */
export type WhatsAppAsk = { enabled: boolean; text: string; anyCountry: boolean };

export type ReadAnswers =
	| { ok: true; values: Record<string, string> }
	| { ok: false; field: string; problem: "missing" | "invalid" };
