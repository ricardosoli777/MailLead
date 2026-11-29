export type SupportArticle = {
	id: string;
	area: string;
	title: string;
	/** Other words people use for it. */
	keywords: string;
	steps: string[];
	href: string;
	/** Who has the screen. Left out, everyone signed in. */
	audience?: "primary" | "domains" | "admin";
};

export type SupportViewer = { isPrimaryAdmin?: boolean; canManageDomains?: boolean; canManageUsers?: boolean };
