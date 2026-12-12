// src/lib/direct-request-messages.ts — email text for direct requests (client-direct-request-spec.md).
// Pure functions so they're easy to test; src/lib/direct-request-notify.ts sends them.
// Amounts shown are the ones on the request (fee copied from Admin → Pricing), never hard-coded.
import { usd } from "@/lib/lead-fee";
import { dollars } from "@/lib/direct-requests";
import { DECLINE_REASON_LABELS } from "@/lib/actions/direct-requests";

export type RequestEvent = "new_request" | "vendor_message" | "couple_message" | "proposal" | "accepted" | "package_accepted" | "declined" | "expired" | "reminder";

export type RequestFacts = {
  vendorName: string;
  coupleFirstName: string | null;
  eventDate: string; // YYYY-MM-DD
  hours: number | null;
  offer: number | null;
  feeCents: number;
  declineReason: string | null;
  declineNote: string | null;
  proposalPrice: number | null;
  startingPrice: number | null;
  base: string; // site origin, e.g. https://www.knotly.net
};

export type EmailText = { to: "vendor" | "couple"; subject: string; text: string };

const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function requestEmail(event: RequestEvent, f: RequestFacts): EmailText {
  const who = f.coupleFirstName ?? "A couple";
  const terms = [f.hours != null && `${f.hours} hrs`, f.offer != null && dollars(f.offer)].filter(Boolean).join(", ");
  const leads = `${f.base}/vendor/dashboard/leads`;
  const mine = `${f.base}/client/dashboard/our-wedding#requests`;
  switch (event) {
    case "new_request":
      return {
        to: "vendor",
        subject: `${who} requested you for ${day(f.eventDate)}${terms ? `: ${terms}` : ""}`,
        text: `${who} asked for you with their own terms${terms ? ` (${terms})` : ""}.\n\nAccept to connect for ${usd(f.feeCents)}, ask a question, send a custom package, or decline:\n${leads}`,
      };
    case "reminder":
      return {
        to: "vendor",
        subject: `${who}'s request expires in less than a day`,
        text: `${who}'s request for ${day(f.eventDate)} expires soon. Accept, ask a question, send a package or decline:\n${leads}`,
      };
    case "package_accepted":
      return {
        to: "vendor",
        subject: `${who} accepted your custom package`,
        text: `${who} accepted your custom package${f.proposalPrice != null ? ` (${dollars(f.proposalPrice)})` : ""}. You're connected, so say hi:\n${f.base}/vendor/dashboard/leads`,
      };
    case "couple_message":
      return { to: "vendor", subject: `${who} replied to your question`, text: `${who} replied about their ${day(f.eventDate)} wedding:\n${leads}` };
    case "vendor_message":
      return { to: "couple", subject: `${f.vendorName} has a question`, text: `${f.vendorName} has a question about your request:\n${mine}` };
    case "proposal":
      return {
        to: "couple",
        subject: `${f.vendorName} sent you a custom package`,
        text: `${f.vendorName} sent a custom package${f.proposalPrice != null ? ` for ${dollars(f.proposalPrice)}` : ""}. Accept it to connect, or decline:\n${mine}`,
      };
    case "accepted":
      return { to: "couple", subject: `${f.vendorName} accepted your request`, text: `${f.vendorName} accepted your request. You're connected, so say hi:\n${mine}` };
    case "declined": {
      const reason = DECLINE_REASON_LABELS[f.declineReason ?? ""] ?? "No reason given";
      const start = f.declineReason === "price" && f.startingPrice != null ? ` Their packages start at ${dollars(f.startingPrice)}.` : "";
      const note = f.declineNote ? `\n\n"${f.declineNote}"` : "";
      return {
        to: "couple",
        subject: `${f.vendorName} declined your request`,
        text: `${f.vendorName} declined: ${reason}.${start}${note}\n\nSee your options, including getting estimates from other vendors:\n${mine}`,
      };
    }
    case "expired":
      return {
        to: "couple",
        subject: `${f.vendorName} didn't respond in time`,
        text: `${f.vendorName} didn't respond to your request in time. You can ask other vendors for estimates:\n${mine}`,
      };
  }
}
