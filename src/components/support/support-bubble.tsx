"use client";

import { HelpCircle, X } from "@/components/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readAiSettings, type AiSettings } from "@/components/marketing/ai-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCurrentUser, type CurrentUser } from "@/hooks/use-current-user";
import { SUPPORT_ARTICLES } from "@/lib/support/articles";
import { canSee, searchSupport } from "@/lib/support/search";
import type { SupportArticle } from "@/lib/support/types";

/** Only the signed-in screens: never the public booking, form, download or sign-in pages. */
const APP_SCREENS = new Set("accounts activity admin agent ai-usage api-keys audit-logs backups branding deliverability domains general licenses mailboxes routing spam-filter webhooks booking calendar archived compose contacts drafts folders import-export inbox promotions rules scheduled sent snoozed spam starred subscriptions trash drive marketing settings".split(" "));

const SUGGESTIONS = ["connect-google", "connect-outlook", "connect-zoom", "connect-caldav", "marketing", "booking-new", "mk-form", "signature", "folders", "mailboxes", "notifications", "password"];

export function SupportBubble() {
	const first = usePathname()?.split("/")[1] ?? "";
	return APP_SCREENS.has(first) ? <SignedInSupport /> : null;
}

function SignedInSupport() {
	const user = useCurrentUser();
	return user ? <SupportPanel user={user} /> : null;
}

function Answer({ article, onOpen }: { article: SupportArticle; onOpen: () => void }) {
	return (
		<div className="space-y-2">
			<p className="text-xs font-medium text-blue-700 dark:text-blue-400">{article.area}</p>
			<p className="font-medium">{article.title}</p>
			<ol className="list-decimal space-y-1 pl-5">
				{article.steps.map((step) => <li key={step}>{step}</li>)}
			</ol>
			<Button asChild size="sm">
				<Link href={article.href} onClick={onOpen}>Abrir essa tela</Link>
			</Button>
		</div>
	);
}

function SupportPanel({ user }: { user: CurrentUser }) {
	const [open, setOpen] = useState(false);
	const [question, setQuestion] = useState("");
	const [selected, setSelected] = useState<string | null>(null);
	const [ai, setAi] = useState<AiSettings | null>(null);
	const [reply, setReply] = useState<{ text: string; error?: boolean } | null>(null);
	const [asking, setAsking] = useState(false);

	useEffect(() => {
		if (!open || !user.isPrimaryAdmin) return;
		void readAiSettings().then(setAi).catch(() => setAi(null));
	}, [open, user.isPrimaryAdmin]);

	useEffect(() => {
		if (!open) return;
		const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
		window.addEventListener("keydown", close);
		return () => window.removeEventListener("keydown", close);
	}, [open]);

	const found = question.trim() ? searchSupport(question, user) : SUGGESTIONS.flatMap((id) => SUPPORT_ARTICLES.filter((article) => article.id === id && canSee(article, user)));
	const article = SUPPORT_ARTICLES.find((item) => item.id === selected);
	const account = ai?.active ? ai.providers[ai.active] : undefined;
	const canAsk = !!(user.isPrimaryAdmin && ai?.active && account?.key && account.model);

	// On a phone the panel covers the screen it just opened.
	const afterOpen = () => {
		if (!window.matchMedia("(min-width: 768px)").matches) setOpen(false);
	};

	const askAi = async () => {
		if (!ai?.active || !account || !question.trim()) return;
		setAsking(true);
		setReply(null);
		try {
			const response = await fetch("/api/marketing/support", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ provider: ai.active, key: account.key, model: account.model, question: question.trim() }),
			});
			const data = (await response.json().catch(() => ({}))) as { answer?: string; error?: string };
			setReply(response.ok && data.answer ? { text: data.answer } : { text: data.error || "A IA não respondeu. Tente de novo.", error: true });
		} catch {
			setReply({ text: "Sem conexão. Tente de novo.", error: true });
		} finally {
			setAsking(false);
		}
	};

	return (
		<>
			{open && (
				<section role="dialog" aria-label="Suporte" className="fixed right-4 bottom-36 z-50 flex max-h-[min(560px,calc(100dvh-11rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-sm text-neutral-900 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">
					<header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
						<p className="font-semibold">Suporte</p>
						<button type="button" aria-label="Fechar o suporte" onClick={() => setOpen(false)} className="rounded-full p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
							<X className="h-4 w-4" />
						</button>
					</header>
					<form
						className="border-b border-neutral-200 p-3 dark:border-neutral-700"
						onSubmit={(event) => {
							event.preventDefault();
							setSelected(found[0]?.id ?? null);
						}}
					>
						<Input
							autoFocus
							value={question}
							maxLength={300}
							aria-label="Sua pergunta"
							placeholder="Ex.: onde fica o marketing?"
							onChange={(event) => {
								setQuestion(event.target.value);
								setSelected(null);
								setReply(null);
							}}
						/>
					</form>
					<div className="min-h-0 flex-1 overflow-y-auto p-4">
						{article ? (
							<div className="space-y-3">
								<button type="button" onClick={() => setSelected(null)} className="text-xs text-neutral-500 hover:underline">← Voltar</button>
								<Answer article={article} onOpen={afterOpen} />
							</div>
						) : (
							<div className="space-y-2">
								<p className="text-xs text-neutral-500">{!question.trim() ? "Perguntas frequentes" : found.length ? "Escolha a resposta" : "Não achei essa resposta. Tente com outras palavras."}</p>
								{found.map((item) => (
									<button key={item.id} type="button" onClick={() => setSelected(item.id)} className="block w-full rounded-lg border border-neutral-200 px-3 py-2 text-left hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
										{item.title}
									</button>
								))}
							</div>
						)}
						{canAsk && question.trim() && (
							<div className="mt-3 space-y-2">
								<Button type="button" variant="outline" size="sm" disabled={asking} onClick={() => void askAi()}>
									{asking ? "Perguntando…" : "Perguntar à IA"}
								</Button>
								{reply && <p role="status" className={reply.error ? "whitespace-pre-wrap text-red-600" : "whitespace-pre-wrap"}>{reply.text}</p>}
							</div>
						)}
					</div>
				</section>
			)}
			<button type="button" aria-expanded={open} aria-label="Suporte" title="Suporte" onClick={() => setOpen((value) => !value)} className="fixed right-4 bottom-20 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700">
				<HelpCircle className="h-6 w-6" />
			</button>
		</>
	);
}
