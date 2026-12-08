// Wedding Party: bridesmaids, groomsmen and everyone standing with the couple. Free.
import { requireCouple } from "@/lib/couple-session";
import { loadWeddingParty } from "@/lib/actions/wedding-party";
import WeddingPartyBoard from "@/components/dashboard/WeddingPartyBoard";

export default async function WeddingPartyPage() {
  const { sb, userId } = await requireCouple();
  const { project, members } = await loadWeddingParty(sb, userId);
  return <WeddingPartyBoard members={members} partnerNames={project?.partner_names ?? null} hasWedding={!!project} />;
}
