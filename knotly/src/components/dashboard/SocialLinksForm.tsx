// src/components/dashboard/SocialLinksForm.tsx — Business page: the vendor's profiles on other sites.
// Couples see only "Connected ✓" for accounts Knotly confirmed (on the owner call), never the links.
// They also count toward the Knotly Score's profile part. Spec: vendor-social-links-knotly-score-spec.md.
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { addSocialLinkAction, removeSocialLinkAction } from "@/app/vendor/dashboard/actions";
import { MAX_SOCIAL_LINKS, PLATFORMS, cleanLink, platformLabel, type Platform } from "@/lib/social-links";
import type { SocialLink } from "@/lib/actions/social-links";
import { useAction } from "./useAction";

export default function SocialLinksForm({ links }: { links: SocialLink[] }) {
  const router = useRouter();
  const add = useAction();
  const remove = useAction();
  const [platform, setPlatform] = useState<Platform | "">("");
  const [url, setUrl] = useState("");
  const [google, setGoogle] = useState<PickedPlace>({ placeId: null, text: "", sessionToken: null });
  const hasGoogle = links.some((l) => l.platform === "google");
  const full = links.length >= MAX_SOCIAL_LINKS;
  const isGoogle = platform === "google";

  // Show the platform we'd file a pasted link under, before saving.
  const preview = !isGoogle && url.trim() ? cleanLink(url, platform || null) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const done = () => {
      setUrl("");
      setPlatform("");
      setGoogle({ placeId: null, text: "", sessionToken: null });
      router.refresh();
    };
    if (isGoogle) {
      if (!google.placeId) return;
      add.run(() => addSocialLinkAction({ platform: "google", placeId: google.placeId!, placesSession: google.sessionToken }), done, "Added.");
    } else {
      add.run(
        () => addSocialLinkAction({ url, platform: platform ? (platform as Exclude<Platform, "google">) : null }),
        done,
        "Added."
      );
    }
  }

  return (
    <section id="social-links" className={`${panelClasses} mt-6 scroll-mt-6 space-y-5 p-6`}>
      <div>
        <h2 className="text-base font-semibold">Your profiles on other sites</h2>
        <p className="mt-1 text-sm text-gray-600">
          Google, Instagram, Facebook, TikTok, YouTube, The Knot and more. Couples don&apos;t see the links: once Knotly
          confirms an account (usually on your owner call), your page shows it as <strong>Connected ✓</strong>, and it
          counts toward your Knotly Score. Your Google rating shows on your page as soon as you add your Google profile.
        </p>
      </div>

      {links.length > 0 && (
        <ul className="divide-y divide-gray-100 text-sm">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-medium">{platformLabel(l.platform)}</span>
                <span className="ml-2 break-all text-gray-600">{l.platform === "google" ? l.label : (l.handle ?? l.url)}</span>
              </span>
              <span className="flex items-center gap-3">
                {l.status === "confirmed" ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">Confirmed ✓</span>
                ) : (
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Waiting for Knotly to confirm</span>
                )}
                <button
                  type="button"
                  disabled={remove.pending}
                  onClick={() => remove.run(() => removeSocialLinkAction(l.id), () => router.refresh())}
                  className="text-xs text-gray-500 underline hover:text-red-700 disabled:opacity-50"
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {remove.error && <p role="alert" className="text-sm text-red-600">{remove.error}</p>}

      {full ? (
        <p className="text-sm text-gray-600">You&apos;ve added the most links ({MAX_SOCIAL_LINKS}). Remove one to add another.</p>
      ) : (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <label className="block">
            <span className={labelClasses}>Site</span>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "")} className={fieldClasses}>
              <option value="">Detect from the link</option>
              {PLATFORMS.filter((p) => !(p.key === "google" && hasGoogle)).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {isGoogle ? (
            <div>
              <label htmlFor="google-business" className={labelClasses}>
                Find your business on Google
              </label>
              <PlaceInput id="google-business" kind="venue" value={google} onChange={setGoogle} placeholder="Business name and city" />
            </div>
          ) : (
            <label className="block">
              <span className={labelClasses}>Link</span>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://instagram.com/yourbusiness"
                inputMode="url"
                maxLength={500}
                className={fieldClasses}
              />
            </label>
          )}
          <button
            type="submit"
            disabled={add.pending || (isGoogle ? !google.placeId : !url.trim() || !!(preview && "error" in preview))}
            className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
          >
            Add
          </button>
          <p className="text-xs text-gray-600 sm:col-span-3">
            {preview && "error" in preview
              ? preview.error
              : preview
                ? `Adds your ${platformLabel(preview.platform)}${preview.handle ? ` (${preview.handle})` : ""}.`
                : isGoogle
                  ? "Pick your business from the list so we can show your Google rating."
                  : null}
          </p>
        </form>
      )}
      {add.error && <p role="alert" className="text-sm text-red-600">{add.error}</p>}
      {add.notice && <p className="text-sm text-emerald-700">{add.notice}</p>}
    </section>
  );
}
