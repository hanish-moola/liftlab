import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export function connectDatabase(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is required");
  // Supabase transaction pooling on Vercel cannot reuse prepared statements.
  return drizzle(postgres(url, { prepare: false }), { schema });
}

export type Database = ReturnType<typeof connectDatabase>;

let pool: Database | undefined;
export function database() {
  return pool ??= connectDatabase();
}
