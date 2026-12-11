// src/app/w/[slug]/layout.tsx — makes the wedding website template fonts (--wsf-*) available to
// every page of a couple's site (home, RSVP, photos, registry, password gate). The fonts aren't
// preloaded: a browser only downloads the ones the site's template uses.
import { siteFontVariables } from "@/lib/site-fonts";

export default function WeddingSiteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`contents ${siteFontVariables}`}>{children}</div>;
}
