// The Join button on /join-wedding/[token].
"use client";
import { Button } from "@/components/ui/Button";
import { useAction } from "@/components/dashboard/useAction";
import { acceptPartnerInviteAction } from "@/app/client/dashboard/actions";

export default function JoinWeddingButton({ token }: { token: string }) {
  const act = useAction();
  return (
    <div className="mt-4">
      <Button type="button" color="cyan" disabled={act.pending} onClick={() => act.run(() => acceptPartnerInviteAction(token))}>
        {act.pending ? "Joining…" : "Join our wedding"}
      </Button>
      {act.error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {act.error}
        </p>
      )}
    </div>
  );
}
