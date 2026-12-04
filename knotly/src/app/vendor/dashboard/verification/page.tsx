// Get Verified now lives on the Account page; this URL (used in emails) jumps to that section.
import { redirect } from "next/navigation";

export default function GetVerifiedRedirect() {
  redirect("/vendor/dashboard/account#verification");
}
