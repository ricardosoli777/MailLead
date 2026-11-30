import { and, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { bookingRules } from "@/db/schema";
import { newId } from "@/lib/ids";
import { readValues, writeValue } from "./rules";
import { defaultLandingPage, readLandingPage } from "./landing-utils";
import type { LandingDocument, LandingEditorData } from "./landing-types";

type Db = ReturnType<typeof getDb>;
export const landingDraftKey = (userId: string) => `landing-draft:${userId}`;
export const landingPublishedKey = (userId: string) => `landing-published:${userId}`;

export async function landingEditorData(db: Db, user: { id: string; name: string }, username: string): Promise<LandingEditorData> {
	const values = await readValues(db, [landingDraftKey(user.id), landingPublishedKey(user.id)]);
	const draft = values.get(landingDraftKey(user.id)) as LandingDocument | undefined;
	const published = values.get(landingPublishedKey(user.id)) as LandingDocument | undefined;
	return { draft: draft ? readLandingPage(draft.page) : defaultLandingPage(user.name), revision: draft?.revision ?? null, publishedRevision: published?.revision ?? null, publishedAt: published?.savedAt ?? null, username };
}

export class LandingConflictError extends Error {
	constructor() { super("O rascunho mudou em outra aba. Recarregue a página antes de salvar ou publicar."); }
}

export async function saveLandingDraft(db: Db, userId: string, input: unknown, expectedRevision: unknown): Promise<LandingDocument> {
	const page = readLandingPage(input);
	const key = landingDraftKey(userId);
	const [existing] = await db.select().from(bookingRules).where(and(eq(bookingRules.key, key), eq(bookingRules.userId, userId))).limit(1);
	const current = existing ? JSON.parse(existing.value) as LandingDocument : null;
	if ((current?.revision ?? null) !== expectedRevision) throw new LandingConflictError();
	const document: LandingDocument = { page, revision: newId("page"), savedAt: Date.now() };
	const values = { value: JSON.stringify(document), updatedAt: new Date() };
	const changed = existing
		? await db.update(bookingRules).set(values).where(and(eq(bookingRules.key, key), eq(bookingRules.userId, userId), eq(bookingRules.value, existing.value))).returning({ key: bookingRules.key })
		: await db.insert(bookingRules).values({ key, userId, ...values }).onConflictDoNothing().returning({ key: bookingRules.key });
	if (!changed.length) throw new LandingConflictError();
	return document;
}

export async function publishLandingDraft(db: Db, userId: string, expectedRevision: unknown): Promise<LandingDocument> {
	const values = await readValues(db, [landingDraftKey(userId)]);
	const draft = values.get(landingDraftKey(userId)) as LandingDocument | undefined;
	if (!draft || draft.revision !== expectedRevision) throw new LandingConflictError();
	const published = { ...draft, page: readLandingPage(draft.page), savedAt: Date.now() };
	await writeValue(db, landingPublishedKey(userId), userId, published);
	return published;
}

export async function publicLandingPage(db: Db, userId: string) {
	const published = (await readValues(db, [landingPublishedKey(userId)])).get(landingPublishedKey(userId)) as LandingDocument | undefined;
	return published ? readLandingPage(published.page) : null;
}

export const unpublishLandingPage = (db: Db, userId: string) => db.delete(bookingRules).where(and(eq(bookingRules.key, landingPublishedKey(userId)), eq(bookingRules.userId, userId)));
