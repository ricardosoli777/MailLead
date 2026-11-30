import type { BookingLandingPage, LandingSection, LandingSectionType } from "./landing-types";

export const MAX_LANDING_SECTIONS = 12;
export const LANDING_SECTION_LABELS: Record<LandingSectionType, string> = { hero: "Apresentação", text: "Texto", benefits: "Benefícios", faq: "Perguntas frequentes", meetings: "Agendamentos" };
export function newLandingSection(type: LandingSectionType, id: string): LandingSection {
	return { id, type, title: LANDING_SECTION_LABELS[type], body: "", enabled: true, items: ["faq", "benefits"].includes(type) ? [{ title: type === "faq" ? "Como funciona?" : "Um benefício", body: "" }] : [], imageUrl: "", imageAlt: "" };
}
export function defaultLandingPage(name = ""): BookingLandingPage {
	return { version: 1, appearance: "light", accent: "#2563eb", ctaLabel: "Escolher horário", meetingIds: null, sections: [
		{ ...newLandingSection("hero", "intro"), title: name ? `Agende uma conversa com ${name}` : "Vamos conversar?", body: "Escolha a reunião e encontre o melhor horário para você." },
		newLandingSection("meetings", "meetings"),
	] };
}

/** Content is plain text: no scripts, HTML, arbitrary CSS or tracking code. */
export function readLandingPage(input: unknown): BookingLandingPage {
	if (!input || typeof input !== "object" || JSON.stringify(input).length > 60_000) throw new Error("A página excedeu o limite de conteúdo.");
	const value = input as Record<string, unknown>;
	const text = (raw: unknown, max: number): string => {
		if (raw === undefined) return "";
		if (typeof raw !== "string" || raw.length > max) throw new Error(`Confira os textos: limite de ${max} caracteres por campo.`);
		return raw.trim();
	};
	if (!Array.isArray(value.sections) || value.sections.length < 2 || value.sections.length > MAX_LANDING_SECTIONS) throw new Error(`Use de 2 a ${MAX_LANDING_SECTIONS} seções.`);
	const ids = new Set<string>();
	const sections = value.sections.map(raw => {
		const section = (raw ?? {}) as Record<string, unknown>;
		const type = section.type as LandingSectionType;
		if (!Object.hasOwn(LANDING_SECTION_LABELS, type)) throw new Error("Tipo de seção inválido.");
		const id = text(section.id, 80);
		if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id)) throw new Error("Confira os identificadores das seções.");
		ids.add(id);
		const imageUrl = type === "hero" ? text(section.imageUrl, 2000) : "";
		const imageAlt = type === "hero" ? text(section.imageAlt, 240) : "";
		if (imageUrl) {
			let url: URL;
			try { url = new URL(imageUrl); } catch { throw new Error("Informe uma URL https completa para a imagem."); }
			if (url.protocol !== "https:" || url.username || url.password) throw new Error("A imagem precisa usar https, sem credenciais na URL.");
			if (!imageAlt) throw new Error("Descreva a imagem para quem usa leitor de tela.");
		}
		const rawItems = section.items ?? [];
		if (!Array.isArray(rawItems) || rawItems.length > 12) throw new Error("Use no máximo 12 itens por seção.");
		const items = rawItems.map(item => ({ title: text(item?.title, 160), body: text(item?.body, 1200) }));
		return { id, type, title: text(section.title, 160), body: text(section.body, 4000), enabled: type === "hero" || type === "meetings" || section.enabled !== false, items, imageUrl, imageAlt };
	});
	if (sections[0].type !== "hero" || sections.filter(section => section.type === "hero").length !== 1 || sections.filter(section => section.type === "meetings").length !== 1) throw new Error("Mantenha uma apresentação no início e uma seção de agendamentos.");
	if (!sections[0].title) throw new Error("Informe o título principal da página.");
	const accent = text(value.accent, 7);
	if (!/^#[0-9a-f]{6}$/i.test(accent)) throw new Error("Escolha uma cor válida.");
	let meetingIds: string[] | null = null;
	if (value.meetingIds !== null && value.meetingIds !== undefined) {
		if (!Array.isArray(value.meetingIds) || value.meetingIds.length > 100 || value.meetingIds.some(id => typeof id !== "string" || id.length > 100)) throw new Error("Confira os tipos de reunião selecionados.");
		meetingIds = [...new Set(value.meetingIds as string[])];
		if (!meetingIds.length) throw new Error("Selecione pelo menos um tipo de reunião ou use todos os tipos públicos.");
	}
	return { version: 1, appearance: value.appearance === "dark" ? "dark" : "light", accent, ctaLabel: text(value.ctaLabel, 60) || "Escolher horário", meetingIds, sections };
}

/** Pick the higher-contrast label against the chosen accent (WCAG relative luminance). */
export function landingButtonText(accent: string): string {
	const rgb = accent.slice(1).match(/../g)!.map(hex => parseInt(hex, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
	const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
	return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? "#000000" : "#ffffff";
}
