// "My Wedding" is now "Our Wedding" (couple-partner-access-spec.md). Old links and emails still work.
import { redirect } from "next/navigation";

export default async function MyWeddingRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x != null) q.append(k, x);
  redirect(`/client/dashboard/our-wedding${q.size ? `?${q}` : ""}`);
}
