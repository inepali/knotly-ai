// src/components/dashboard/PublicPageSavedNotice.tsx — after a vendor saves a change, tell them
// their public page has the change and to refresh it if it's open. Shown once (the note's cookie
// is cleared as soon as it's on screen).
"use client";
import { useEffect, useState } from "react";
import { PUBLIC_SAVED_COOKIE_NAME } from "./public-page-saved";

export default function PublicPageSavedNotice({ path }: { path: string | null }) {
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => {
    if (path) document.cookie = `${PUBLIC_SAVED_COOKIE_NAME}=; Max-Age=0; path=/`;
  }, [path]);
  if (!path || hidden === path) return null;
  return (
    <div role="status" className="mb-6 flex items-start justify-between gap-3 rounded-lg bg-cyan-50 px-4 py-3 text-sm text-cyan-900">
      <p>
        Saved. Your public page has the change. If it&apos;s open in another tab, refresh it to see it.{" "}
        <a href={path} target="_blank" rel="noopener noreferrer" className="font-medium underline">
          View public page ↗
        </a>
      </p>
      <button type="button" onClick={() => setHidden(path)} className="shrink-0 text-cyan-900/70 hover:text-cyan-900" aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
