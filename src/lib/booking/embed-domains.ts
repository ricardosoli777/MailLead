/** Which sites may frame an owner's booking page (R17.3), kept next to the scheduling rules. */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { embedUsername } from "@/lib/security/embed";
import { frameAncestors, readDomains } from "./embed-domains-utils";
import { embedKey, readValues, writeValue } from "./rules";

type Db = ReturnType<typeof getDb>;

export const getEmbedDomains = async (db: Db, userId: string): Promise<string[]> => readDomains((await readValues(db, [embedKey(userId)])).get(embedKey(userId))) ?? [];

export const saveEmbedDomains = (db: Db, userId: string, domains: string[]) => writeValue(db, embedKey(userId), userId, domains);

/** The frame-ancestors for an embeddable page. A failed lookup frames nowhere rather than everywhere. */
export async function embedAncestors(env: CloudflareEnv, pathname: string): Promise<string> {
	const username = embedUsername(pathname);
	if (!username) return "'self'";
	try {
		const db = getDb(env);
		const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.bookingUsername, username)).limit(1);
		return owner ? frameAncestors(await getEmbedDomains(db, owner.id)) : "*";
	} catch (error) {
		console.error("Embedding sites could not be read", error);
		return "'self'";
	}
}
