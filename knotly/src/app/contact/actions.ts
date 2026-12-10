"use server";
// Server action behind the /contact form.
import { headers } from "next/headers";
import { Resend } from "resend";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { hashIp } from "@/lib/public-chat-session";
import { takeHelpQuota } from "@/lib/help-limit";
import { CONTACT } from "@/lib/contact";
import { CONTACT_DAILY_LIMIT, sendContactMessage, type ContactInput } from "@/lib/actions/contact";

export async function sendContactAction(input: ContactInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const ipHash = hashIp((await headers()).get("x-forwarded-for"));
  const {
    data: { user },
  } = await (await supabaseServer()).auth.getUser();
  const userId = user && !user.is_anonymous ? user.id : null;

  const r = await sendContactMessage(supabaseAdmin, input, {
    ipHash,
    userId,
    takeQuota: () => takeHelpQuota(`contact:${userId ?? ipHash}`, CONTACT_DAILY_LIMIT),
    sendEmail: async (m) => {
      const key = process.env.RESEND_API_KEY;
      if (!key) throw new Error("RESEND_API_KEY is not set");
      const { error } = await new Resend(key).emails.send({
        from: process.env.EMAIL_FROM!,
        to: process.env.DEV_EMAIL_TO ?? process.env.SUPPORT_EMAIL ?? CONTACT.email,
        replyTo: m.replyTo,
        subject: m.subject,
        text: m.text,
      });
      if (error) throw new Error(error.message);
    },
  });
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}
