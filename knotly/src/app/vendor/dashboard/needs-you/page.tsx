// "Needs You" was renamed to Leads. This stays so old links (emails, bookmarks) keep working.
import { redirect } from "next/navigation";

export default function NeedsYouMoved() {
  redirect("/vendor/dashboard/leads");
}
