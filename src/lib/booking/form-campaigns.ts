/** Durable outbox: a campaign starts only after the booking confirmation was queued and the contact is eligible. */
import { and, eq, like } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRules, bookings } from "@/db/schema";
import { canReceive } from "@/lib/marketing/contacts";
import { firstStep, readGraph } from "@/lib/marketing/flows-utils";
import { getOptions } from "./options";
import { writeValue } from "./rules";

export async function queueFormCampaign(env: CloudflareEnv, eventId: string, bookingId: string, userId: string) {
	if (!env.MARKETING_DB) return;
	const campaignId = (await getOptions(getDb(env), eventId)).campaignId;
	if (campaignId) await writeValue(getDb(env), `form-campaign:${bookingId}`, userId, { campaignId, bookingId, createdAt: Date.now() });
}

export async function runFormCampaigns(env: CloudflareEnv, now = Date.now()) {
	if (!env.MARKETING_DB) return;
	const db = getDb(env), marketing = env.MARKETING_DB;
	const rows = await db.select().from(bookingRules).where(like(bookingRules.key, "form-campaign:%")).orderBy(bookingRules.updatedAt).limit(100);
	for (const row of rows) {
		try {
			const job = JSON.parse(row.value) as { campaignId: string; bookingId: string; createdAt: number };
			const [booking] = await db.select().from(bookings).where(and(eq(bookings.id, job.bookingId), eq(bookings.userId, row.userId))).limit(1);
			const remove = () => db.delete(bookingRules).where(eq(bookingRules.key, row.key));
			if (!booking || ["canceled", "declined"].includes(booking.status) || now - job.createdAt > 30 * 86_400_000) { await remove(); continue; }
			if (booking.status !== "confirmed" || now - job.createdAt < 10_000) { await db.update(bookingRules).set({ updatedAt: new Date(now) }).where(eq(bookingRules.key, row.key)); continue; }
			const campaign = await marketing.prepare("SELECT id, list_id, status, steps FROM marketing_flows WHERE id = ?").bind(job.campaignId).first<{ id: string; list_id: string; status: string; steps: string }>();
			if (!campaign) { await remove(); continue; }
			const contact = await marketing.prepare("SELECT id FROM marketing_contacts WHERE email = ?").bind(booking.guestEmail.toLowerCase()).first<{ id: string }>();
			if (campaign.status === "active" && contact && await canReceive(marketing, contact.id, campaign.list_id)) {
				const first = firstStep(readGraph(campaign.steps));
				if (first) await marketing.prepare("INSERT OR IGNORE INTO marketing_flow_runs (flow_id, contact_id, step_id, status, next_check_at, created_at) VALUES (?, ?, ?, 'active', ?, ?)").bind(campaign.id, contact.id, first, now, now).run();
				await remove();
			} else await db.update(bookingRules).set({ updatedAt: new Date(now) }).where(eq(bookingRules.key, row.key));
		} catch (error) { console.error("Calendar form campaign deferred", { key: row.key, error }); }
	}
}
