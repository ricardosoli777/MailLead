export type LeadAlertSettings = { push: boolean; whatsapp: boolean; phone: string };

/** One sign-up, as the owner hears about it. Everything but `origin` was typed by a stranger. */
export type Lead = { origin: string; name: string; email: string; phone?: string; when?: string };

export type LeadAlertChannels = {
	push: (title: string, body: string) => Promise<void>;
	whatsapp: (phone: string, text: string) => Promise<void>;
};
