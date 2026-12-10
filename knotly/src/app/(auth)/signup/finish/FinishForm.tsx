"use client";
import { useActionState, useState } from "react";
import { finishGoogleSignup } from "./actions";
import { buttonClasses } from "@/components/ui/fields";

export default function FinishForm({ email, couplesOpen, initialRole }: { email: string; couplesOpen: boolean; initialRole: "couple" | "vendor" }) {
  const [state, action, pending] = useActionState(finishGoogleSignup, {});
  const [role, setRole] = useState<"couple" | "vendor">(couplesOpen ? initialRole : "vendor");
  return (
    <form
      action={action}
      className="my-2 max-w-sm space-y-4 rounded-3xl bg-white p-6 text-left shadow-xl shadow-gray-900/10 ring-1 ring-gray-900/5"
    >
      <p className="text-lg font-medium tracking-tight text-gray-900">Finish creating your account</p>
      <p className="text-sm text-gray-600">
        Signed in as <span className="font-medium text-gray-900">{email}</span> with Google.
      </p>
      <input type="hidden" name="role" value={role} />
      {couplesOpen ? (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account type">
          {(
            [
              ["couple", "Planning a wedding"],
              ["vendor", "Wedding vendor"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={role === value}
              onClick={() => setRole(value)}
              className={`rounded-lg border px-3 py-2 text-sm ${
                role === value ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 text-gray-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-900">
          Knotly is open to wedding vendors in the Carolinas first. Planning a wedding?{" "}
          <a href="/coming-soon" className="font-semibold underline">
            Join the couple waitlist
          </a>
          .
        </p>
      )}
      <label className="flex gap-2 text-sm text-gray-800">
        <input type="checkbox" name="terms" />
        <span>I agree to Knotly&apos;s{" "}
        <a href="/terms" target="_blank" rel="noreferrer" className="font-medium text-cyan-700 underline">
          Terms
        </a>{" "}
        and{" "}
        <a href="/privacy" target="_blank" rel="noreferrer" className="font-medium text-cyan-700 underline">
          Privacy Policy
        </a>
        , including AI-assisted messaging.</span>
      </label>
      <button
        disabled={pending}
        className={`${buttonClasses("primary", "md")} w-full`}
      >
        {pending ? "Please wait…" : role === "vendor" ? "Create vendor account" : "Create account"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
