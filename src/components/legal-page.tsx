import Link from "next/link";
import { getHomeBranding } from "@/app/home-server-utils";
import { LegalLinks } from "./legal-links";

export type LegalSection = { id: string; title: string; paragraphs: string[] };

export async function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: LegalSection[] }) {
	const branding = await getHomeBranding();
	return (
		<div lang="pt-BR" className="safe-area min-h-dvh bg-[#f6f8fc] text-neutral-900">
			<header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-8">
				<Link href="/" className="flex items-center gap-3 font-semibold"><img src={branding.hasCustomIcon ? "/api/branding/icon" : "/icon-96.png"} width={32} height={32} alt="" />{branding.appName}</Link>
				<Link href="/" className="text-sm text-blue-700 hover:underline">Voltar ao início</Link>
			</header>
			<main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
				<p className="text-sm font-semibold text-blue-700">Transparência e confiança</p>
				<h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
				<p className="mt-5 max-w-3xl text-lg leading-8 text-neutral-600">{intro}</p>
				<p className="mt-4 text-sm text-neutral-500">Última atualização: <time dateTime="2026-12-08">8 de dezembro de 2026</time></p>
				<div className="mt-10 grid items-start gap-8 lg:grid-cols-[240px_1fr]">
					<nav aria-label="Nesta página" className="rounded-2xl border border-neutral-200 bg-white p-5 lg:sticky lg:top-6"><p className="mb-4 font-semibold">Nesta página</p><ol className="space-y-3 text-sm leading-5">{sections.map((section, index) => <li key={section.id}><a href={`#${section.id}`} className="text-neutral-600 hover:text-blue-700">{index + 1}. {section.title}</a></li>)}</ol></nav>
					<article className="space-y-9 rounded-3xl border border-neutral-200 bg-white p-6 sm:p-10">{sections.map((section, index) => <section key={section.id} id={section.id} className="scroll-mt-6"><h2 className="mb-4 text-xl font-semibold">{index + 1}. {section.title}</h2><div className="space-y-4 text-base leading-7 text-neutral-600">{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div></section>)}</article>
				</div>
			</main>
			<footer className="mx-auto max-w-6xl space-y-4 px-5 py-8"><p className="text-center text-sm text-neutral-600">Contato: <a href="mailto:suporte@ricardosoares.ia.br" className="text-blue-700 underline underline-offset-4">suporte@ricardosoares.ia.br</a></p><LegalLinks /></footer>
		</div>
	);
}
