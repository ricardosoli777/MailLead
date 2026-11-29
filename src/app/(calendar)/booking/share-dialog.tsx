"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DialogFrame } from "@/components/dialog-frame";
import { X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { authFetch } from "@/lib/auth/client";
import { signatureLink } from "@/lib/booking/embed-utils";
import { INVITE_DAYS } from "@/lib/booking/invite-days";
import type { ShareDialogProps } from "./share-dialog-types";

export function ShareDialog({ username, event, onClose }: ShareDialogProps) {
	const { t } = useLanguage();
	const closed = !!event.rules?.inviteOnly;
	const [link, setLink] = useState(() => (closed ? "" : `${window.location.origin}/c/${username}/${event.slug}`));
	const [qr, setQr] = useState("");
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const [days, setDays] = useState(7);

	useEffect(() => {
		let active = true;
		if (link) void QRCode.toDataURL(link, { width: 480, margin: 1 }).then((url) => { if (active) setQr(url); });
		return () => { active = false; };
	}, [link]);

	async function newInvite() {
		setBusy(true);
		setMessage("");
		try {
			const response = await authFetch(`/api/booking/${event.id}/invite`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }) });
			if (!response.ok) throw new Error();
			const { token } = (await response.json()) as { token: string };
			setLink(`${window.location.origin}/c/${username}/${event.slug}?convite=${token}`);
		} catch {
			setMessage(t("booking.share.failed"));
		} finally {
			setBusy(false);
		}
	}

	async function copy(text: string, html?: string) {
		try {
			// A formatted copy pastes as a link into the signature editor.
			if (html && typeof ClipboardItem !== "undefined") await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
			else await navigator.clipboard.writeText(text);
			setMessage(t("booking.linkCopied"));
		} catch {
			setMessage(t("booking.copyFailed"));
		}
	}

	return createPortal(
		<div className="dialog-overlay fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-black/40 p-4" onPointerDown={(press) => { if (press.target === press.currentTarget) onClose(); }}>
			<DialogFrame label={event.name} onClose={onClose} className="dialog-content max-h-[calc(100vh-4rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl">
				<div className="flex items-start gap-3">
					<h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-neutral-900">{event.name}</h2>
					<button type="button" aria-label={t("public.close")} onClick={onClose} className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
				</div>
				{closed && <p className="mt-2 text-sm text-neutral-600">{t("booking.share.onceHint")}</p>}
				{closed && <div className="mt-3 flex flex-wrap items-center gap-2">
						<Select aria-label={t("booking.share.expires")} value={String(days)} onChange={(change) => setDays(Number(change.target.value))} className="w-auto">
							{INVITE_DAYS.map((value) => <option key={value} value={value}>{value ? t("booking.share.expiresIn", { count: value }) : t("booking.share.noExpiry")}</option>)}
						</Select>
						<Button type="button" variant="outline" disabled={busy} onClick={() => void newInvite()}>{t("booking.share.newLink")}</Button>
					</div>}
				{link && <>
					<Input readOnly value={link} aria-label={t("booking.copyLink")} onFocus={(focus) => focus.target.select()} className="mt-4" />
					<div className="mt-3 flex flex-wrap gap-2">
						<Button type="button" onClick={() => void copy(link)} className="bg-blue-600 text-white hover:bg-blue-500">{t("booking.copyLink")}</Button>
						{!closed && <Button type="button" variant="outline" onClick={() => void copy(link, signatureLink(link, t("booking.share.signatureText")))}>{t("booking.share.signature")}</Button>}
						{typeof navigator.share === "function" && <Button type="button" variant="outline" onClick={() => void navigator.share({ title: event.name, url: link }).catch(() => undefined)}>{t("booking.types.share")}</Button>}
					</div>
					{qr && <div className="mt-4 flex flex-col items-center gap-2">
						{/* A generated data URL: nothing for an image optimiser to do. */}
						{/* eslint-disable-next-line @next/next/no-img-element */}
						<img src={qr} alt={t("booking.share.qr")} className="h-48 w-48 rounded-lg bg-white" />
						<a href={qr} download={`${event.slug}-qr.png`} className="text-sm font-medium text-blue-700 hover:underline">{t("booking.share.downloadQr")}</a>
					</div>}
				</>}
				{message && <p role="status" className="mt-3 text-sm text-neutral-600">{message}</p>}
			</DialogFrame>
		</div>,
		document.body,
	);
}
