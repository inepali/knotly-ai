// src/lib/checklist-email.ts — the weekly "coming up" email for Tasks & Checklist (no I/O here).
import { shortDate } from "@/lib/checklist";

export type ReminderTask = { title: string; due: string; mine: boolean; helper?: string | null };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function taskReminderEmail(o: { to: string; name: string | null; tasks: ReminderTask[]; today: string; link: string; max?: number }) {
  const max = o.max ?? 10;
  const overdue = o.tasks.filter((t) => t.due < o.today);
  const shown = o.tasks.slice(0, max);
  const more = o.tasks.length - shown.length;
  const line = (t: ReminderTask) => `${t.title} (${t.due < o.today ? "overdue, was due" : "due"} ${shortDate(t.due, +o.today.slice(0, 4))})${t.mine ? " · yours" : t.helper ? ` · for ${t.helper}` : ""}`;
  const subject = overdue.length
    ? `${overdue.length} wedding task${overdue.length === 1 ? " is" : "s are"} overdue`
    : `${o.tasks.length} wedding task${o.tasks.length === 1 ? "" : "s"} coming up`;
  const hi = o.name?.trim() ? `Hi ${o.name.trim().split(/\s+/)[0]},` : "Hi,";
  const intro = "Here's what's on your Knotly checklist for the next two weeks:";
  const tail = more > 0 ? `…and ${more} more.` : "";
  const off = "You get this because weekly task emails are on. Turn them off at the top of your checklist.";
  return {
    to: o.to,
    subject,
    text: [hi, "", intro, ...shown.map((t) => `- ${line(t)}`), tail, "", `Open your checklist: ${o.link}`, "", off].filter((l, i, a) => l || a[i - 1]).join("\n"),
    html: `<p>${esc(hi)}</p><p>${esc(intro)}</p><ul>${shown.map((t) => `<li>${esc(line(t))}</li>`).join("")}</ul>${tail ? `<p>${esc(tail)}</p>` : ""}<p><a href="${o.link}">Open your checklist</a></p><p style="color:#888;font-size:12px">${esc(off)}</p>`,
  };
}
