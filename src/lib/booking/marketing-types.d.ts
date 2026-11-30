export type BookingMarketing = { listId: string; tags: string[]; consentText: string; doubleOptIn: boolean };

/** What the editor sends: `newList` names a list to create and use. */
export type BookingMarketingInput = BookingMarketing & { newList: string };

export type BookingContact = {
	eventId: string;
	eventName: string;
	name: string;
	email: string;
	noticeText: string;
	awaitingPayment?: boolean;
	deferredCampaignId?: string;
	/** Answers to the type's questions, kept on the contact. */
	fields?: Record<string, string>;
	/** Present only after submission with a visible WhatsApp notice (or a legacy opt-in). */
	whatsapp?: { phone: string; text: string };
	/** Mails the link; used only when the type asks for confirmation. */
	sendConfirmation: (email: string, token: string, listId: string) => Promise<void>;
};
