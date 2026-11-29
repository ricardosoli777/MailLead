export type BookingProvider = "microsoft" | "zoom";
export type ProviderApp = { clientId: string; clientSecret: string; tenant: string };
export type ProviderTokens = { accessToken: string; refreshToken: string; expiresAt: number };
export type ProviderRouteParams = { params: Promise<{ provider: string }> };
