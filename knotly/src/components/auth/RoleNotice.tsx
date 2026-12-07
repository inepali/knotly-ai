// src/components/auth/RoleNotice.tsx — after Google sign-in on the "wrong" tab (?notice=role):
// the account keeps its role (google-sso-spec.md D5), so say which one they were signed in to.
"use client";
import { useSearchParams } from "next/navigation";

export default function RoleNotice({ role }: { role: "couple" | "vendor" }) {
  const params = useSearchParams();
  if (params.get("notice") !== "role") return null;
  return (
    <p className="mb-6 rounded-lg bg-cyan-50 px-4 py-3 text-sm text-cyan-900">
      You already have a {role === "vendor" ? "vendor" : "couple"} account with this Google email, so we signed you in to it.
    </p>
  );
}
