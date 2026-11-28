/** The real channels: browser push to the primary administrator and the owner's WhatsApp connection. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { sendPushContent } from "@/lib/push/server";
import { readSetting } from "@/lib/marketing/engine";
import type { Lead, LeadAlertChannels } from "@/lib/marketing/lead-alert-types";
import { notifyNewLead } from "@/lib/marketing/lead-alert";
import { sendWhatsAppText, type WhatsAppConfig } from "@/lib/marketing/whatsapp";

export const leadAlertChannels = (env: CloudflareEnv, db: D1Database): LeadAlertChannels => ({
	push: async (title, body) => {
		const owners = await getDb(env).select({ id: users.id }).from(users).where(eq(users.isPrimaryAdmin, true)).limit(1);
		await sendPushContent(env, owners.map((owner) => owner.id), { title, body, tag: `lead-${Date.now()}`, url: "/marketing/contatos" });
	},
	whatsapp: async (phone, text) => {
		const config = await readSetting<WhatsAppConfig>(db, "whatsapp");
		if (!config) throw new Error("O WhatsApp não está conectado.");
		await sendWhatsAppText(config, phone, text);
	},
});

/** Never fails the sign-up that caused it. */
export async function alertNewLead(env: CloudflareEnv, db: D1Database, lead: Lead) {
	try {
		await notifyNewLead(db, lead, leadAlertChannels(env, db));
	} catch (error) {
		console.error("Lead alert failed", error instanceof Error ? error.message : error);
	}
}
