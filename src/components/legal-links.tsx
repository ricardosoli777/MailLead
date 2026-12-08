import Link from "next/link";

export function LegalLinks() {
	return <nav aria-label="Informações legais" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-neutral-600"><Link className="underline-offset-4 hover:underline" href="/privacidade">Política de Privacidade</Link><Link className="underline-offset-4 hover:underline" href="/termos">Termos de Uso</Link></nav>;
}
