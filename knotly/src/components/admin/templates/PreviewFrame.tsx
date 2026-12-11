// src/components/admin/templates/PreviewFrame.tsx — inside the designer's preview iframe. Waits for
// the draft look (and optional real-site content) from the designer, then draws the wedding site.
"use client";
import { useEffect, useState } from "react";
import WeddingSite from "@/components/website/WeddingSite";
import { PREVIEW_MSG, sampleSite, samplePhotoSrc, type PreviewMessage } from "@/lib/template-preview";
import { sitePhotoUrl } from "@/lib/wedding-site";

const photoSrc = (path: string) => samplePhotoSrc(path) ?? sitePhotoUrl(path);

export default function PreviewFrame() {
  const [msg, setMsg] = useState<PreviewMessage | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // Only the designer page on this same site (our parent window) can drive the preview.
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const d = e.data as PreviewMessage | null;
      if (d?.type === PREVIEW_MSG) setMsg(d);
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: `${PREVIEW_MSG}-ready` }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!msg) return <p className="p-8 text-center text-sm text-gray-500">Loading preview…</p>;
  const site = msg.site ? { ...msg.site, look: msg.look } : sampleSite(msg.look, msg.sections);
  // Links inside the preview would navigate the iframe away; the preview is for looking only.
  return (
    <div
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("a, button")) e.preventDefault();
      }}
    >
      <WeddingSite site={site} photoSrc={photoSrc} />
    </div>
  );
}
