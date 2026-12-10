// src/lib/actions/contact.ts — the public /contact form. The message is saved first (so nothing is
// lost), then emailed to the support mailbox (SUPPORT_EMAIL, Help Scout) with Reply-To set to the
// sender, so the team answers from the mailbox. A honeypot and a per-network daily cap keep bots out;
// a bot that fills the honeypot gets the same "sent" answer and nothing is saved.
import { z } from "zod";
import { CONTACT_TYPES } from "@/lib/contact";
import { fail, ok, parseInput, type Sb } from "./result";

export const CONTACT_DAILY_LIMIT = 5;

const types = CONTACT_TYPES.map((t) => t.value) as [string, ...string[]];

export const ContactInput = z.object({
  name: z.string().trim().min(1, "Add your name.").max(100, "Keep your name under 100 characters."),
  email: z
    .string()
    .trim()
    .max(254, "That email is too long.")
    .pipe(z.email("Enter a valid email."))
    .transform((e) => e.toLowerCase()),
  contactType: z.enum(types, { error: "Pick a reason for contacting us." }),
  subject: z.string().trim().min(1, "Add a subject.").max(150, "Keep the subject under 150 characters."),
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters).").max(5000, "Keep the message under 5,000 characters."),
  // Honeypot: a hidden field people never fill in.
  website: z.string().optional(),
});
export type ContactInput = z.input<typeof ContactInput>;

export type ContactDeps = {
  /** Count one message for this sender; false once today's cap is reached. */
  takeQuota: () => Promise<boolean>;
  /** Email the support mailbox. Throws on failure; the saved message is kept either way. */
  sendEmail: (m: { replyTo: string; subject: string; text: string }) => Promise<void>;
  ipHash: string | null;
  userId: string | null;
};

export async function sendContactMessage(admin: Sb, input: unknown, deps: ContactDeps) {
  const p = parseInput(ContactInput, input);
  if (!p.ok) return p;
  const i = p.data;
  if (i.website) return ok({ sent: true }); // bot: look successful, do nothing

  if (!(await deps.takeQuota())) return fail("You've sent a few messages today. Please email us instead, or try again tomorrow.");

  const { data, error } = await admin
    .from("contact_messages")
    .insert({
      name: i.name,
      email: i.email,
      contact_type: i.contactType,
      subject: i.subject,
      message: i.message,
      user_id: deps.userId,
      ip_hash: deps.ipHash,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[contact] save", error.code, error.message);
    return fail("Couldn't send that. Please try again, or email us.");
  }

  const type = CONTACT_TYPES.find((t) => t.value === i.contactType)?.label ?? i.contactType;
  try {
    await deps.sendEmail({
      replyTo: i.email,
      subject: `[Contact · ${type}] ${i.subject}`,
      text: `From: ${i.name} <${i.email}>\nReason: ${type}\n${deps.userId ? `Knotly user: ${deps.userId}\n` : ""}\n${i.message}\n\n— Sent from knotly.net/contact (message ${(data as { id: string }).id})`,
    });
    await admin.from("contact_messages").update({ emailed: true }).eq("id", (data as { id: string }).id);
  } catch (e) {
    // Saved already; the team can still find it in contact_messages.
    console.error("[contact] email", e instanceof Error ? e.message : e);
  }
  return ok({ sent: true });
}
