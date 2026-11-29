import type { FormField, WhatsAppAsk } from "@/lib/forms/types";

export type FormBuilderProps = {
	fields: FormField[];
	onChange: (fields: FormField[]) => void;
	/** Left out where nothing records a WhatsApp permission. */
	whatsapp?: { value: WhatsAppAsk; onChange: (value: WhatsAppAsk) => void };
};
