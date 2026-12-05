// src/app/api/knowledge/questions/route.ts — "Questions your agent couldn't answer" on the Knowledge page.
// GET: open questions, repeats grouped, most asked first. POST { ids, action: "dismiss" }: hide them.
// Answering happens by adding an FAQ (POST /api/knowledge with questionIds).
import type { NextRequest } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fail } from "@/lib/auth";

type Row = { id: string; question: string; question_key: string; created_at: string };
type OpenQuestion = { ids: string[]; question: string; count: number; lastAskedAt: string };

async function userId() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  return user ? { sb, id: user.id } : null;
}

export async function GET() {
  const u = await userId();
  if (!u) return fail("Please sign in.", 401);
  // RLS: only this vendor's questions.
  const { data, error } = await u.sb
    .from("vendor_unanswered_questions")
    .select("id, question, question_key, created_at")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return fail(error.message, 500);

  const groups = new Map<string, OpenQuestion>();
  for (const r of (data ?? []) as Row[]) {
    const g = groups.get(r.question_key);
    if (g) {
      g.ids.push(r.id);
      g.count++;
    } else groups.set(r.question_key, { ids: [r.id], question: r.question, count: 1, lastAskedAt: r.created_at });
  }
  const questions = [...groups.values()].sort((a, b) => b.count - a.count || b.lastAskedAt.localeCompare(a.lastAskedAt));
  return Response.json({ ok: true, questions: questions.slice(0, 50) });
}

const Dismiss = z.object({ action: z.literal("dismiss"), ids: z.array(z.uuid()).min(1).max(50) });

export async function POST(req: NextRequest) {
  const u = await userId();
  if (!u) return fail("Please sign in.", 401);
  const parsed = Dismiss.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const { error } = await supabaseAdmin
    .from("vendor_unanswered_questions")
    .update({ resolved_at: new Date().toISOString(), resolution: "dismissed" })
    .eq("vendor_id", u.id) // only the signed-in vendor's own questions
    .in("id", parsed.data.ids)
    .is("resolved_at", null);
  if (error) return fail(error.message, 500);
  return Response.json({ ok: true });
}
