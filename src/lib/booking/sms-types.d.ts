export type SmsProvider = "off" | "twilio" | "zernio";

export type SmsConfig = {
	provider: SmsProvider;
	/** Phone number, sender name, or a Twilio Messaging Service SID. */
	from: string;
	/** Twilio only. */
	accountSid: string;
	/** Minutes before the meeting the one reminder goes out. */
	leadMinutes: number;
	/** Most messages a day, tests included. */
	dailyLimit: number;
	/** Dial codes that may be messaged, digits only. */
	countries: string[];
};

/** As stored: the API secret is sealed, and the address of the stop link comes from the server. */
export type StoredSmsConfig = SmsConfig & { secret: string; origin: string };

export type SmsConsent = { phone: string; token: string; at: string };
