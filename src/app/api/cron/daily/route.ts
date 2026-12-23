import { database } from "../../../../server/db";
import { daily } from "../../../../server/jobs/daily";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response(null, { status: 401 });
  }
  await daily(database());
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
