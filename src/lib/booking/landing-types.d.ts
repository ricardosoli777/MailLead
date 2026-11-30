export type LandingSectionType = "hero" | "text" | "benefits" | "faq" | "meetings";
export type LandingSection = {
	id: string;
	type: LandingSectionType;
	title: string;
	body: string;
	enabled: boolean;
	items: { title: string; body: string }[];
	imageUrl: string;
	imageAlt: string;
};
export type BookingLandingPage = {
	version: 1;
	appearance: "light" | "dark";
	accent: string;
	ctaLabel: string;
	meetingIds: string[] | null;
	sections: LandingSection[];
};
export type LandingDocument = { page: BookingLandingPage; revision: string; savedAt: number };
export type LandingEditorData = { draft: BookingLandingPage; revision: string | null; publishedRevision: string | null; publishedAt: number | null; username: string };
