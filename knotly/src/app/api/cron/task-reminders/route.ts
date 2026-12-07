// src/app/api/cron/task-reminders/route.ts — weekly: email each couple member (who hasn't turned it off)
// their open tasks that are overdue or due in the next 14 days (tasks-checklist-spec.md).
// Scheduled in vercel.json; Vercel Cron sends Authorization: Bearer $CRON_SECRET.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { sendEmailBatch } from "@/lib/email";
import { taskReminderEmail, type ReminderTask } from "@/lib/checklist-email";
import { isPublicRelease } from "@/lib/release";
import { siteUrl } from "@/lib/site";

type Row = { project_id: string; user_id: string; email: string; full_name: string | null; tasks: ReminderTask[] };

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  // Phase 1: couples aren't open yet (beta testers only), so no couple emails go out.
  if (!isPublicRelease()) return Response.json({ sent: 0, skipped: "couples not open" });

  const { data, error } = await db.rpc("checklist_reminder_batch", { p_limit: 100 });
  if (error) {
    console.error("[cron/task-reminders]", error.message);
    return new Response(error.message, { status: 500 });
  }
  const rows = (data ?? []) as Row[];
  if (!rows.length) return Response.json({ sent: 0 });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const link = `${siteUrl()}/client/dashboard/checklist`;
  const { ids, error: sendError } = await sendEmailBatch(rows.map((r) => taskReminderEmail({ to: r.email, name: r.full_name, tasks: r.tasks, today, link })));
  if (sendError) console.error("[cron/task-reminders] send", sendError);
  let sent = 0;
  for (const [i, r] of rows.entries()) {
    if (!ids[i]) continue;
    sent++;
    await db.rpc("mark_task_reminded", { p_project: r.project_id, p_user: r.user_id });
  }
  return Response.json({ sent, of: rows.length });
}
