// Refer a Friend now lives on the Account page; this URL (used in emails) jumps to that section.
import { redirect } from "next/navigation";

export default function ReferaFriendRedirect() {
  redirect("/vendor/dashboard/account#referrals");
}
