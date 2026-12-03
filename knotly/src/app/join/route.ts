// /join?ref=CODE — a vendor's referral link. Remembers the code for 30 days and sends them to
// vendor sign-up; the code is saved to their account when they verify their email.
import { NextResponse } from "next/server";
import { REFERRAL_COOKIE, REFERRAL_COOKIE_DAYS, ReferralCode } from "@/lib/referrals";

export function GET(req: Request) {
  const url = new URL(req.url);
  const res = NextResponse.redirect(new URL("/signup?role=vendor", url.origin));
  const code = ReferralCode.safeParse(url.searchParams.get("ref") ?? "");
  if (code.success) {
    res.cookies.set(REFERRAL_COOKIE, code.data, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: REFERRAL_COOKIE_DAYS * 86_400,
    });
  }
  return res;
}
