"use client";
// The Refer a vendor page: copy/share the link, the referred vendors' progress, and adding a code.
import { useState } from "react";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import { applyReferralCodeAction, setReferralCodeAction } from "@/app/vendor/dashboard/actions";
import { REFERRAL_CAP_PER_YEAR, type Invitee } from "@/lib/referrals";

const STATUS: Record<Invitee["status"], { text: string; tone: string }> = {
  pending: { text: "Getting verified", tone: "bg-cyan-100 text-cyan-900" },
  rewarded: { text: "+$20 earned", tone: "bg-emerald-100 text-emerald-900" },
  capped: { text: "Verified (yearly limit reached)", tone: "bg-gray-100 text-gray-700" },
  expired: { text: "Expired", tone: "bg-gray-100 text-gray-500" },
  blocked: { text: "Not eligible", tone: "bg-gray-100 text-gray-500" },
  reversed: { text: "Reversed", tone: "bg-red-100 text-red-900" },
};

const date = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const usd = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

export default function ReferralsPanel(p: {
  code: string | null;
  url: string | null;
  message: string | null;
  invitees: Invitee[];
  earnedCents: number;
  paidThisYear: number;
  capReached: boolean;
  referredBy: { name: string; status: string | null } | null;
  canAddCode: boolean;
  /** ISO date when the vendor may change their code again; null = they can now. */
  nextCodeChange?: string | null;
}) {
  const [copied, setCopied] = useState("");
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
    }
  };

  return (
    <div className="mt-6 space-y-4">
      <section className={clsx(panelClasses, "p-5")}>
        <h2 className="font-semibold">Your referral link</h2>
        {p.url && p.code ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input readOnly value={p.url} aria-label="Your referral link" className={clsx(fieldClasses, "min-w-0 flex-1")} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={() => copy("link", p.url!)} className="rounded-lg bg-cyan-500 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-600">
                {copied === "link" ? "Copied ✔" : "Copy link"}
              </button>
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Or share your code: <strong className="font-mono tracking-wider">{p.code}</strong>{" "}
              <button type="button" onClick={() => copy("code", p.code!)} className="text-cyan-700 underline">
                {copied === "code" ? "copied" : "copy"}
              </button>
            </p>
            <EditCode current={p.code} nextChange={p.nextCodeChange ?? null} />
            {p.message && (
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <a href={`mailto:?subject=${encodeURIComponent("Join me on Knotly")}&body=${encodeURIComponent(p.message)}`} className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-700 hover:border-gray-400">
                  Email
                </a>
                <a href={`sms:?&body=${encodeURIComponent(p.message)}`} className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-700 hover:border-gray-400">
                  Text
                </a>
                <button type="button" onClick={() => copy("msg", p.message!)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-700 hover:border-gray-400">
                  {copied === "msg" ? "Copied ✔" : "Copy message"}
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-gray-600">Save your business details to get your referral link.</p>
        )}
      </section>

      <section className={clsx(panelClasses, "p-5")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Vendors you referred</h2>
          <p className="text-sm text-gray-600">
            Earned {usd(p.earnedCents)} · {p.paidThisYear} of {REFERRAL_CAP_PER_YEAR} paid this year
          </p>
        </div>
        {p.capReached && (
          <p className="mt-2 text-sm text-amber-800">You&apos;ve reached this year&apos;s limit. Thank you for growing Knotly!</p>
        )}
        {p.invitees.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No one yet. Share your link with a photographer, planner or florist you trust.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100">
            {p.invitees.map((i) => (
              <li key={i.name + i.joined} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{i.name}</span>
                  <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", STATUS[i.status].tone)}>{STATUS[i.status].text}</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Joined {date(i.joined)}
                  {i.status === "pending" && i.expiresAt && <> · verify by {date(i.expiresAt)}</>}
                  {i.status === "pending" && (
                    <>
                      {" "}· {i.steps.call ? "✔" : "○"} owner call · {i.steps.review ? "✔" : "○"} client review · {i.steps.business ? "✔" : "○"} business confirmed
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {p.referredBy ? (
        <p className="text-sm text-gray-600">
          You were referred by <strong>{p.referredBy.name}</strong>.
          {p.referredBy.status === "pending" && " Get verified and you'll both get credit."}
        </p>
      ) : (
        p.canAddCode && <AddCode />
      )}
    </div>
  );
}

function AddCode() {
  const router = useRouter();
  const { pending, error, notice, run } = useAction();
  const [code, setCode] = useState("");
  return (
    <form
      className={clsx(panelClasses, "p-5")}
      onSubmit={(e) => {
        e.preventDefault();
        run(() => applyReferralCodeAction(code), () => router.refresh(), "Referral added.");
      }}
    >
      <label htmlFor="ref-code" className="font-semibold">
        Did another vendor refer you?
      </label>
      <p className="mt-1 text-sm text-gray-600">Add their code within your first 14 days.</p>
      <div className="mt-3 flex gap-2">
        <input id="ref-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="GOLDEN7" className={clsx(fieldClasses, "max-w-48 uppercase")} />
        <button type="submit" disabled={pending || !code.trim()} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:border-gray-400 disabled:opacity-50">
          Add code
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      {notice && <p className="mt-2 text-sm text-emerald-700">{notice}</p>}
    </form>
  );
}

/** "Edit code": pick your own code (once every 30 days). Links with the old code keep working. */
function EditCode({ current, nextChange }: { current: string; nextChange: string | null }) {
  const router = useRouter();
  const { pending, error, notice, run } = useAction();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(current);
  if (nextChange)
    return <p className="mt-1 text-xs text-gray-500">You can change your code again on {date(nextChange)}.</p>;
  if (!open)
    return (
      <p className="mt-1 text-sm">
        <button type="button" onClick={() => setOpen(true)} className="text-cyan-700 underline">
          Edit code
        </button>
        {notice && <span className="ml-2 text-emerald-700">{notice}</span>}
      </p>
    );
  return (
    <form
      className="mt-3 rounded-lg bg-gray-50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => setReferralCodeAction(code),
          () => {
            setOpen(false);
            router.refresh();
          },
          "Code updated. Links with your old code still work."
        );
      }}
    >
      <label htmlFor="my-ref-code" className="text-sm font-semibold">
        Your new code
      </label>
      <p className="text-xs text-gray-600">
        4 to 10 capital letters and numbers 2–9 (no I, O, 0 or 1). You can change it once every 30 days.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="my-ref-code"
          value={code}
          maxLength={10}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          className={clsx(fieldClasses, "max-w-48 font-mono uppercase tracking-wider")}
        />
        <button
          type="submit"
          disabled={pending || !code.trim() || code === current}
          className="rounded-lg bg-cyan-500 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50"
        >
          Save
        </button>
        <button type="button" onClick={() => { setOpen(false); setCode(current); }} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
          Cancel
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    </form>
  );
}
