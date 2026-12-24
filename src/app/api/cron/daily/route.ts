import { createHash, timingSafeEqual } from "node:crypto";
import { database } from "../../../../server/db";
import { daily } from "../../../../server/jobs/daily";
import { jobFailure } from "../../../../server/jobs/queue";

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 });
  }
  let ok = false;
  try {
    ok = await daily(database());
  } catch (error) {
    console.error(jobFailure("maintenance", error));
  }
  return Response.json({ ok }, { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
