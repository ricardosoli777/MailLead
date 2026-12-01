"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { DialogFrame } from "@/components/dialog-frame";
import { X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { bookingEmbedCode, type EmbedVariant } from "@/lib/booking/embed-utils";
import type { EmbedDialogProps } from "./embed-dialog-types";
import { EmbedDomains } from "./embed-domains";

export function EmbedDialog({ username, slug, title, onClose }: EmbedDialogProps) {
	const { t } = useLanguage();
	const [copied, setCopied] = useState(false);
	const [variant, setVariant] = useState<EmbedVariant>("inline");
	const code = bookingEmbedCode(window.location.origin, username, slug, variant, t("booking.share.signatureText"));
	return createPortal(
		<div className="dialog-overlay fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-black/40 p-4" onPointerDown={(press) => { if (press.target === press.currentTarget) onClose(); }}>
			<DialogFrame label={title} onClose={onClose} className="dialog-content max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
				<div className="flex items-start gap-3">
					<h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-neutral-900">{title}</h2>
					<button type="button" aria-label={t("public.close")} onClick={onClose} className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
				</div>
				<p className="mt-2 text-sm text-neutral-600">{t("booking.embed.hint")}</p>
				<Select aria-label={t("booking.embed.variant")} value={variant} onChange={(change) => { setVariant(change.target.value as EmbedVariant); setCopied(false); }} containerClassName="mt-3 flex w-full" className="w-full">
					<option value="inline">{t("booking.embed.inline")}</option>
					<option value="button">{t("booking.embed.button")}</option>
					<option value="floating">{t("booking.embed.floating")}</option>
				</Select>
				<Textarea readOnly value={code} rows={8} aria-label={t("booking.embed.code")} onFocus={(focus) => focus.target.select()} className="mt-4 resize-y font-mono text-xs" />
				<EmbedDomains />
				<div className="mt-4 flex flex-wrap justify-end gap-2">
					<a href={`/embed/${[username, slug].filter(Boolean).join("/")}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-100">{t("booking.embed.preview")}</a>
					<Button type="button" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))} className="h-10 rounded-lg bg-blue-600 px-4 text-white hover:bg-blue-500">{copied ? t("booking.embed.copied") : t("booking.embed.copy")}</Button>
				</div>
			</DialogFrame>
		</div>,
		document.body,
	);
}
