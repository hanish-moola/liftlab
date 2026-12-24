import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export function missingVercelCA() {
  return !!(process.env.VERCEL || process.env.VERCEL_ENV) && !process.env.DATABASE_CA_CERT?.trim();
}

export function connectDatabase(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is required");
  if (missingVercelCA()) throw new Error("DATABASE_CA_CERT is required on Vercel");
  const ca = process.env.DATABASE_CA_CERT?.trim().replaceAll("\\n", "\n");
  // Supabase transaction pooling on Vercel cannot reuse prepared statements.
  return drizzle(postgres(url, {
    prepare: false,
    ssl: ca ? { ca, rejectUnauthorized: true } : undefined,
  }), { schema });
}

export type Database = ReturnType<typeof connectDatabase>;

let pool: Database | undefined;
export function database() {
  return pool ??= connectDatabase();
}
