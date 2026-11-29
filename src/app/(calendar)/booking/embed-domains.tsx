"use client";

// Which sites may show the owner's booking page inside theirs. One list for all their meeting types.
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/auth/client";

export function EmbedDomains() {
	const { t } = useLanguage();
	const [text, setText] = useState("");
	// Saving is offered only once the stored list is on screen, so an empty box never overwrites it.
	const [loaded, setLoaded] = useState(false);
	const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

	useEffect(() => {
		let active = true;
		void authFetch("/api/booking/embed-domains")
			.then(async (response) => (response.ok ? ((await response.json()) as { domains: string[] }) : null))
			.then((data) => { if (active && data) { setText(data.domains.join("\n")); setLoaded(true); } })
			.catch(() => { if (active) setState("error"); });
		return () => { active = false; };
	}, []);

	async function save() {
		setState("saving");
		const response = await authFetch("/api/booking/embed-domains", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domains: text.split("\n") }) }).catch(() => null);
		if (!response?.ok) return setState("error");
		setText(((await response.json()) as { domains: string[] }).domains.join("\n"));
		setState("saved");
	}

	return (
		<div className="mt-4 border-t border-neutral-200 pt-4">
			<label className="block text-sm font-medium text-neutral-700">
				{t("booking.embed.domains")}
				<Textarea value={text} rows={3} disabled={!loaded} onChange={(event) => { setText(event.target.value); setState("idle"); }} className="mt-2 resize-y" />
			</label>
			<p className="mt-1 text-xs text-neutral-500">{t("booking.embed.domainsHint")}</p>
			{state === "error" && <p role="alert" className="mt-1 text-xs text-red-600">{t("booking.embed.domainsError")}</p>}
			<Button type="button" disabled={!loaded || state === "saving"} onClick={() => void save()} className="mt-2 h-9 rounded-lg bg-neutral-100 px-3 text-neutral-800 hover:bg-neutral-200">{state === "saved" ? t("booking.embed.domainsSaved") : t("booking.embed.domainsSave")}</Button>
		</div>
	);
}
