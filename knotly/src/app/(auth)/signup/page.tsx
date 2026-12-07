// src/app/(auth)/signup/page.tsx — choose Couple or Wedding vendor, then create the account.
// /signup?role=vendor preselects the vendor choice. Before the public release (PUBLIC_RELEASE off)
// only vendor accounts can be created; couples are pointed to /coming-soon.
// The role is saved by /api/auth/verify.
// /signup?role=couple&metro=charlotte-nc&need=photographer (from the public listing pages) sends a
// new couple to Our Wedding with that city and vendor type filled in.
// /signup?role=couple&next=/wedding-vendors/… (from "Save this conversation" in a vendor's chat)
// brings the couple back to that vendor's page; the chat itself is claimed by /api/auth/verify.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { redirectUnfinishedAccount } from "@/lib/unfinished-account";
import { weddingPrefillPath } from "@/lib/listing";
import { safeReturnPath } from "@/lib/public-chat";
import { isPublicRelease, smsCodesEnabled } from "@/lib/release";
import { googleSignInEnabled } from "@/lib/oauth-state";

export const metadata: Metadata = { title: "Create your account · Knotly" };

type Param = string | string[] | undefined;
const one = (p: Param) => (Array.isArray(p) ? p[0] : p);

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: Param; metro?: Param; need?: Param; next?: Param }>;
}) {
  const { role, metro, need, next } = await searchParams;
  await redirectUnfinishedAccount();
  // Couple links (listing pages, "Save this conversation") go to the waitlist while couples are closed.
  if (!isPublicRelease() && one(role) === "couple") redirect("/coming-soon");
  return (
    <AuthPanel
      mode="signup"
      couplesOpen={isPublicRelease()}
      phoneEnabled={smsCodesEnabled()}
      googleEnabled={googleSignInEnabled()}
      role={one(role) === "vendor" ? "vendor" : "couple"}
      coupleNext={safeReturnPath(one(next)) ?? weddingPrefillPath(one(metro), one(need)) ?? undefined}
    />
  );
}
