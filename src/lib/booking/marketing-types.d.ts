export type BookingMarketing = { listId: string; tags: string[]; consentText: string };

/** What the editor sends: `newList` names a list to create and use. */
export type BookingMarketingInput = BookingMarketing & { newList: string };

export type BookingContact = { eventId: string; eventName: string; name: string; email: string; noticeText: string };
