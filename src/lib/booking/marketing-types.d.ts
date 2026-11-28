export type BookingMarketing = { listId: string; tags: string[]; consentText: string; doubleOptIn: boolean };

/** What the editor sends: `newList` names a list to create and use. */
export type BookingMarketingInput = BookingMarketing & { newList: string };

export type BookingContact = {
	eventId: string;
	eventName: string;
	name: string;
	email: string;
	noticeText: string;
	/** Mails the link; used only when the type asks for confirmation. */
	sendConfirmation: (email: string, token: string, listId: string) => Promise<void>;
};
