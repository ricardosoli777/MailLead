/** Asks for an item's confirmation e-mail with the AI configured in this browser, if any. */
import type { ConfirmationKind, ConfirmationText } from "@/lib/marketing/confirmation-types";
import { readAiSettings } from "./ai-store";
import { marketingRequest } from "./marketing-request";

export async function draftConfirmationFor(kind: ConfirmationKind, id: string, name: string, about = "", again = false) {
	const settings = await readAiSettings().catch(() => null);
	const account = settings?.active ? settings.providers[settings.active] : undefined;
	const ai = account?.key && account.model ? { provider: settings!.active, key: account.key, model: account.model } : {};
	const result = await marketingRequest<{ draft: ConfirmationText | null; drafted: boolean }>("/api/marketing/confirmation/draft", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ kind, id, name, about, again, ...ai }),
	});
	return { ...result, hasAi: "key" in ai };
}
