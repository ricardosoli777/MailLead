/** Finds the article for a question typed in everyday words, without sending it anywhere. */
import { SUPPORT_ARTICLES } from "./articles";
import type { SupportArticle, SupportViewer } from "./types";

const STOP = new Set("a o os as um uma de do da dos das em no na nos nas para pra por com e ou que como onde fica ficam eu meu minha meus minhas se ser ter faco fazer quero preciso consigo posso vejo ver acho achar ai la aqui isso esse essa nao sim mais coloco colocar coloca".split(" "));

export const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Enough of Portuguese plurals and verb endings for "agendar", "agendamento" and "agendados" to meet. */
const stem = (word: string) => (word.length > 5 ? word.slice(0, Math.max(5, word.length - 3)) : word.replace(/s$/, ""));

const words = (text: string) => normalize(text).split(" ").filter((word) => word.length > 1 && !STOP.has(word)).map(stem);

const matches = (list: string[], word: string) => list.some((item) => item === word || (word.length >= 4 && item.startsWith(word)) || (item.length >= 4 && word.startsWith(item)));

const INDEX = SUPPORT_ARTICLES.map((article) => ({ article, title: words(article.title), keywords: words(article.keywords), body: words(`${article.area} ${article.steps.join(" ")}`) }));

export function canSee(article: SupportArticle, viewer: SupportViewer | null): boolean {
	if (!article.audience) return true;
	if (viewer?.isPrimaryAdmin) return true;
	if (article.audience === "domains") return !!viewer?.canManageDomains;
	return article.audience === "admin" && !!viewer?.canManageUsers;
}

/** The best articles first; none when nothing in the question is known. */
export function searchSupport(question: string, viewer: SupportViewer | null, limit = 3): SupportArticle[] {
	const asked = [...new Set(words(question))];
	if (!asked.length) return [];
	// A word found in few articles says more than one found everywhere.
	const weight = new Map(asked.map((word) => [word, Math.log(1 + INDEX.length / (1 + INDEX.filter((entry) => matches(entry.keywords, word) || matches(entry.title, word)).length))]));
	return INDEX.filter((entry) => canSee(entry.article, viewer))
		.map((entry) => ({
			article: entry.article,
			score: asked.reduce((sum, word) => sum + weight.get(word)! * (matches(entry.title, word) ? 3 : matches(entry.keywords, word) ? 2 : matches(entry.body, word) ? 0.4 : 0), 0),
		}))
		.filter((entry) => entry.score >= 1.5)
		.sort((a, b) => b.score - a.score)
		.filter((entry, _, all) => entry.score >= all[0].score * 0.5)
		.slice(0, limit)
		.map((entry) => entry.article);
}

/** The whole guide as text, for the optional AI answer. Only what this person has on screen. */
export const supportGuide = (viewer: SupportViewer | null) =>
	SUPPORT_ARTICLES.filter((article) => canSee(article, viewer)).map((article) => `## ${article.area}: ${article.title}\nEndereço: ${article.href}\n${article.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`).join("\n\n");
