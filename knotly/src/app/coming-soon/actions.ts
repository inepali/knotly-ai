"use server";
// Server action behind the /coming-soon form.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { joinWaitlist } from "@/lib/actions/waitlist";

export async function joinWaitlistAction(input: unknown) {
  return joinWaitlist(supabaseAdmin, input);
}
