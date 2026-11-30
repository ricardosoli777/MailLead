import { getDb } from "@/db";
import { readValues } from "./rules";
import type { GoogleCalendarSettings } from "./google-calendars-types";
export const googleCalendarSettingsKey = (userId: string) => `google-calendars:${userId}`;
export async function googleCalendarSettings(env: CloudflareEnv, userId: string): Promise<GoogleCalendarSettings> {
	return (await readValues(getDb(env), [googleCalendarSettingsKey(userId)])).get(googleCalendarSettingsKey(userId)) as GoogleCalendarSettings | undefined ?? { hidden: [], blocking: ["primary"], destination: "primary" };
}
