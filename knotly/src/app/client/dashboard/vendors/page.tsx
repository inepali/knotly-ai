// Estimates now live on Our Wedding (step 4, "Estimates in"), as cards the couple opens there.
// This route stays so old links, emails and notifications still land in the right place.
import { redirect } from "next/navigation";

export default function EstimatesRedirect() {
  redirect("/client/dashboard/our-wedding?step=4");
}
