import { getServerSecret } from "@/lib/security/server-secret";

/** What seals the calendar links and tokens kept in the database. */
export const integrationKey = async (env: CloudflareEnv) => env.CONFIG_ENCRYPTION_KEY?.trim() || getServerSecret(env);
