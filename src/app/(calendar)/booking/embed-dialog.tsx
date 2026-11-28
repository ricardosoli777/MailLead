"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { DialogFrame } from "@/components/dialog-frame";
import { X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { bookingEmbedCode } from "@/lib/booking/embed-utils";
import type { EmbedDialogProps } from "./embed-dialog-types";

export function EmbedDialog({ username, slug, title, onClose }: EmbedDialogProps) {
	const { t } = useLanguage();
	const [copied, setCopied] = useState(false);
	const code = bookingEmbedCode(window.location.origin, username, slug);
	return createPortal(
		<div className="dialog-overlay fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-black/40 p-4" onPointerDown={(press) => { if (press.target === press.currentTarget) onClose(); }}>
			<DialogFrame label={title} onClose={onClose} className="dialog-content w-full max-w-xl rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
				<div className="flex items-start gap-3">
					<h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-neutral-900">{title}</h2>
					<button type="button" aria-label={t("public.close")} onClick={onClose} className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
				</div>
				<p className="mt-2 text-sm text-neutral-600">{t("booking.embed.hint")}</p>
				<Textarea readOnly value={code} rows={8} aria-label={t("booking.embed.code")} onFocus={(focus) => focus.target.select()} className="mt-4 resize-y font-mono text-xs" />
				<div className="mt-4 flex flex-wrap justify-end gap-2">
					<a href={`/embed/${[username, slug].filter(Boolean).join("/")}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-100">{t("booking.embed.preview")}</a>
					<Button type="button" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))} className="h-10 rounded-lg bg-blue-600 px-4 text-white hover:bg-blue-500">{copied ? t("booking.embed.copied") : t("booking.embed.copy")}</Button>
				</div>
			</DialogFrame>
		</div>,
		document.body,
	);
}
