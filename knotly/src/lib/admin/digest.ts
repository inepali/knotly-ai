// src/lib/admin/digest.ts — the 8:30 AM ET admin digest (admin-dashboard-spec.md §11, A6).
// Pure: one email per admin, a "Yours" section and a "Team" section. Skipped when both are empty.
import type { NeedCard } from "./needs";
import { etDateTime } from "./time";

export type DigestInput = {
  adminName: string;
  isOwner: boolean;
  site: string;
  myCalls: { business: string; at: string | null }[];
  myAssigned: number;
  team: { signups: number; activated: number; verified: number };
  needs: NeedCard[];
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function buildDigest(d: DigestInput): { subject: string; html: string; text: string } | null {
  const needs = d.needs.filter((n) => n.key !== "approvals" || d.isOwner);
  const yours: string[] = [];
  for (const c of d.myCalls) yours.push(`Call with ${c.business}${c.at ? ` at ${etDateTime(c.at)}` : ""}`);
  if (d.myAssigned) yours.push(`${d.myAssigned} item${d.myAssigned === 1 ? "" : "s"} assigned to you`);
  const approvals = needs.find((n) => n.key === "approvals");
  if (d.isOwner && approvals) yours.push(`${approvals.total} owner approval${approvals.total === 1 ? "" : "s"} waiting`);

  const t = d.team;
  const hasTeam = t.signups + t.activated + t.verified > 0 || needs.length > 0;
  if (!yours.length && !hasTeam) return null;

  const lines = needs.map(
    (n) => `${n.red ? "🔴 " : ""}${n.label}: ${n.total}${n.unassigned ? ` (${n.unassigned} unassigned)` : ""}`
  );
  const summary = `Yesterday: ${t.signups} sign-up${t.signups === 1 ? "" : "s"}, ${t.activated} activated, ${t.verified} verified`;
  const subject = `Knotly admin: ${needs.length ? `${needs.reduce((n, x) => n + x.total, 0)} waiting` : "daily summary"}${yours.length ? `, ${yours.length} for you` : ""}`;

  const li = (s: string) => `<li>${esc(s)}</li>`;
  const html = [
    `<p>Good morning ${esc(d.adminName)},</p>`,
    yours.length ? `<h3 style="margin:16px 0 4px">Yours</h3><ul>${yours.map(li).join("")}</ul>` : "",
    `<h3 style="margin:16px 0 4px">Team</h3><p>${esc(summary)}</p>`,
    lines.length
      ? `<ul>${needs.map((n, i) => `<li><a href="${esc(d.site + n.href)}">${esc(lines[i])}</a></li>`).join("")}</ul>`
      : "<p>Nothing waiting.</p>",
    `<p><a href="${esc(d.site)}/admin">Open the admin dashboard</a></p>`,
    `<p style="font-size:12px;color:#888">Turn this email off on the Team page.</p>`,
  ].join("");
  const text = [
    `Good morning ${d.adminName},`,
    yours.length ? `\nYours:\n${yours.map((y) => `- ${y}`).join("\n")}` : "",
    `\nTeam:\n${summary}`,
    lines.length ? lines.map((l) => `- ${l}`).join("\n") : "Nothing waiting.",
    `\n${d.site}/admin`,
  ].join("\n");
  return { subject, html, text };
}
