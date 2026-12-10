// src/components/help/HelpWidget.tsx — the collapsible Help button in both dashboards.
"use client";
import { useState } from "react";
import HelpChat from "./HelpChat";

const SUGGESTIONS = {
  couple: ["How do I get estimates from vendors?", "What does Post to vendors do?", "How does the budget page work?"],
  vendor: ["How do I publish my listing?", "What are the autonomy levels?", "How do I block dates?"],
};

export default function HelpWidget({ role }: { role: "couple" | "vendor" }) {
  const [open, setOpen] = useState(false);
  // A vertical tab on the right edge (letters stacked upright: H/E/L/P), centred, tucked slightly off-screen (slides in on hover/focus),
  // so it never covers page buttons at the bottom on phones and iPads. The panel opens beside it.
  return (
    <>
      {open && (
        <section
          aria-label="Help"
          className="fixed top-1/2 right-12 z-40 flex h-[28rem] max-h-[70dvh] w-[calc(100vw-4rem)] max-w-sm -translate-y-1/2 flex-col rounded-2xl bg-white p-4 shadow-2xl shadow-gray-900/20 ring-1 ring-gray-900/10 print:hidden"
        >
          <header className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Help</h2>
            <button type="button" className="text-xs text-gray-500 underline" onClick={() => setOpen(false)}>
              Close
            </button>
          </header>
          <p className="mb-3 text-xs text-gray-500">Ask how Knotly works. Help can&apos;t make changes for you; it points you to the right page.</p>
          <HelpChat suggestions={SUGGESTIONS[role]} placeholder="How do I…?" />
        </section>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="fixed top-1/2 right-0 z-40 -translate-y-1/2 translate-x-1 cursor-pointer rounded-l-lg bg-cyan-700 px-2.5 py-4 text-sm font-semibold text-white shadow-lg shadow-gray-900/20 transition-[translate,background-color] uppercase tracking-[0.15em] [text-orientation:upright] [writing-mode:vertical-rl] hover:translate-x-0 hover:bg-cyan-800 focus-visible:translate-x-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 active:bg-cyan-900 print:hidden"
      >
        {open ? "Close" : "Help"}
      </button>
    </>
  );
}
