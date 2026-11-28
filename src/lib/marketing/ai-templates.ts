/** Turns the e-mails of a proposal into stored templates. */
import { newId } from "@/lib/ids";
import type { AiEmail } from "./ai-utils";
import { readFooter } from "./footer";
import { parseDesign } from "./render";
import { STARTERS } from "./starters";

/** `add` prepares one e-mail and returns its id; nothing is written until `save`. */
export async function templateWriter(db: D1Database, prefix: string, now: number) {
	// The signature the owner already wrote, if any.
	const latest = await db.prepare("SELECT design FROM marketing_templates ORDER BY updated_at DESC LIMIT 1").first<{ design: string }>();
	const base = latest ? (JSON.parse(latest.design) as (typeof STARTERS)[number]["design"]) : STARTERS[0].design;
	const footer = (await readFooter(db)) ?? base.footer;
	const inserts: D1PreparedStatement[] = [];
	let problem = "";
	return {
		add(email: AiEmail) {
			const id = newId("tpl");
			const parsed = parseDesign({ accent: base.accent, footer, preheader: email.preheader, blocks: email.blocks });
			if ("error" in parsed) problem = `${email.name}: ${parsed.error}`;
			else inserts.push(db.prepare("INSERT INTO marketing_templates (id, name, subject, design, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
				.bind(id, `${prefix} · ${email.name}`.slice(0, 120), email.subject, JSON.stringify(parsed.design), now, now));
			return id;
		},
		/** Returns why nothing was written, or an empty string. */
		async save() {
			if (!problem && inserts.length) await db.batch(inserts);
			return problem;
		},
	};
}
