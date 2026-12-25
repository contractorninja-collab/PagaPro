import { NextResponse } from "next/server";
import { withDatabaseScope } from "@/lib/database-context";
import { processWhatsAppOutbox } from "@/modules/notifications/services/whatsapp-outbox-processor";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily sweep of the WhatsApp outbox, invoked by Vercel Cron (vercel.json).
 * Messages are normally sent right after the action that queued them; this
 * picks up retries and anything an interrupted run left behind.
 *
 * Auth: like api/cron/leave-accrual, CRON_SECRET is the gate (no user).
 */
export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET not configured" }, { status: 503 });
  }
  const authHeader = req.headers.get("authorization")?.trim() ?? "";
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  return withDatabaseScope({ purpose: "maintenance" }, async () => {
    const summary = await processWhatsAppOutbox({ limit: 1000 });
    return NextResponse.json({ ok: true, ...summary });
  });
}
