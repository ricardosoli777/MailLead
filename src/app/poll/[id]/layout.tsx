import type { Metadata } from "next";

// A poll is reached by its link only; search engines have no business listing it.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PollLayout({ children }: { children: React.ReactNode }) {
	return children;
}
