// src/components/ui/SiteHeader.tsx — header for the public pages. Picks the links by launch phase
// (phased-launch-spec.md): before public release "/" is the vendor page, so the header is for vendors
// (anchors on /for-vendors, a "For couples" link to the couple page) and "Get started" is vendor signup.
// After release "/" is the couple home and the header points couples around, with "For vendors".
// The couple page passes audience="couples": before release it lives at /for-couples, so its links stay
// on that page and its button is the couple waitlist (couples can't sign up yet).
import { isPublicRelease } from "@/lib/release";
import { SiteHeaderNav } from "./SiteHeaderNav";

const VENDOR_PHASE_LINKS = [
  ["How it works", "/#steps"],
  ["Pricing", "/#pricing"],
  ["For couples", "/for-couples"],
  ["FAQs", "/faq#vendors"],
  ["Contact", "/contact"],
] as const;

const COUPLE_PHASE_LINKS = [
  ["How it works", "/for-couples#how"],
  ["Pricing", "/for-couples#pricing"],
  ["FAQs", "/faq#couples"],
  ["Contact", "/contact"],
] as const;

const PUBLIC_LINKS = [
  ["How it works", "/#how"],
  ["Planning tools", "/#planning"],
  ["For vendors", "/for-vendors"],
  ["Find vendors", "/wedding-vendors"],
  ["FAQs", "/faq"],
  ["Contact", "/contact"],
] as const;

export function SiteHeader({ audience }: { audience?: "couples" } = {}) {
  const open = isPublicRelease();
  if (!open && audience === "couples") {
    return <SiteHeaderNav links={COUPLE_PHASE_LINKS} startHref="/coming-soon" startLabel="Join the waitlist" />;
  }
  return <SiteHeaderNav links={open ? PUBLIC_LINKS : VENDOR_PHASE_LINKS} startHref={open ? "/signup" : "/signup?role=vendor"} />;
}
