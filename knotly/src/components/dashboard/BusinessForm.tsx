// src/components/dashboard/BusinessForm.tsx — the vendor's Business page: profile, publish, reviews.
"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { fieldClasses, labelClasses, panelClasses, buttonClasses } from "@/components/ui/fields";
import { VENDOR_CATEGORIES, categoryLabel } from "@/lib/categories";
import {
  cancelCategoryChangeAction,
  deleteReviewAction,
  publishAction,
  requestCategoryChangeAction,
  saveBusinessAction,
} from "@/app/vendor/dashboard/actions";
import { categoryBanner, needsCategoryConfirm, type CategoryRequest } from "@/lib/category-lock";
import { useAction } from "./useAction";
import MetroSelect, { type MetroChoice } from "@/components/ui/MetroSelect";
import ReviewRequests, { type Client, type SentRequest } from "./ReviewRequests";
import { reviewBadge } from "@/lib/review-requests";
import { signupCreditNotice } from "@/lib/signup-credit";
import { formatPhone } from "@/lib/phone";
import { FounderBadge } from "@/components/listing/FounderBadge";

type Review = { id: string; author_name: string; rating: number | null; body: string; verified: boolean; source?: string | null };
type Vendor = {
  businessName: string;
  category: string;
  bio: string;
  metro: string;
  website: string;
  /** Shown to couples only after they open an estimate. */
  businessPhone: string;
  businessEmail: string;
  /** The sign-in email, used on the couple's contact card when no business email is set. */
  loginEmail: string;
  published: boolean;
  /** "What you do" is locked once saved (vendor-category-lock-spec.md). */
  categoryLocked: boolean;
  categoryRequest: CategoryRequest | null;
  /** Founder Member: badge next to the business name (founder-vendors-spec.md v2 §4). */
  isFounder?: boolean;
  packageCount: number;
  reviews: Review[];
  clients: Client[];
  reviewRequests: SentRequest[];
};
type Metro = MetroChoice;

export default function BusinessForm({
  vendor,
  metros,
  publicPath,
  publicUrl,
}: {
  vendor: Vendor | null;
  metros: Metro[];
  publicPath: string | null; // the public, search-friendly page for this listing
  publicUrl: string | null;
}) {
  const [v, setV] = useState({
    businessName: vendor?.businessName ?? "",
    category: vendor?.category ?? "",
    bio: vendor?.bio ?? "",
    metro: vendor?.metro ?? "",
    website: vendor?.website ?? "",
    businessPhone: formatPhone(vendor?.businessPhone),
    businessEmail: vendor?.businessEmail ?? "",
  });
  const save = useAction();
  const publish = useAction();
  const cancelReq = useAction();
  const [confirming, setConfirming] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const locked = !!vendor?.categoryLocked;
  const banner = categoryBanner(locked, vendor?.categoryRequest ?? null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value }));

  function doSave() {
    setConfirming(false);
    save.run(
      () =>
        saveBusinessAction({
          businessName: v.businessName.trim() || undefined,
          // A locked category isn't sent: it can only change after Knotly releases it.
          category: locked ? undefined : ((v.category || undefined) as never),
          bio: v.bio.trim() || undefined,
          metro: v.metro || undefined,
          website: v.website.trim() || undefined,
          // Sent even when empty, so clearing the box clears it.
          ...(vendor || v.businessPhone.trim() ? { businessPhone: v.businessPhone.trim() } : {}),
          ...(vendor || v.businessEmail.trim() ? { businessEmail: v.businessEmail.trim() } : {}),
        }),
      undefined,
      (r) => {
        const credit = "signupCreditCents" in r ? (r.signupCreditCents ?? 0) : 0;
        return credit > 0 ? `Saved. ${signupCreditNotice(credit)}` : "Saved.";
      }
    );
  }

  const missing = [
    !vendor && "save your business name and type",
    vendor && !vendor.bio && "a short bio",
    vendor && !vendor.metro && "your metro area",
    vendor && !vendor.packageCount && "at least one package",
  ].filter(Boolean) as string[];

  return (
    <div className="mt-6 space-y-6">
      {banner?.kind === "released" && (
        <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900 ring-1 ring-emerald-200">
          <span className="font-semibold">You can now choose what you do.</span> Pick the right category and save.
        </p>
      )}
      {banner?.kind === "declined" && (
        <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
          <span className="font-semibold">We kept {categoryLabel(v.category)}.</span>
          {banner.request.admin_note ? ` ${banner.request.admin_note}` : ""}
        </p>
      )}
      <ConfirmCategoryDialog
        open={confirming}
        category={v.category}
        pending={save.pending}
        onCancel={() => setConfirming(false)}
        onConfirm={doSave}
      />
      {locked && <RequestChangeDialog open={requesting} current={v.category} onClose={() => setRequesting(false)} />}
      <form
        className={`${panelClasses} grid gap-4 p-6 sm:grid-cols-2`}
        onSubmit={(e) => {
          e.preventDefault();
          // Saving the category locks it, so the vendor confirms first (first save, or after a release).
          if (needsCategoryConfirm(locked, v.category)) setConfirming(true);
          else doSave();
        }}
      >
        <div className="block">
          <label htmlFor="business-name" className={labelClasses}>
            Business name
          </label>
          {/* Founders: the input gives up a column so the badge sits beside it; below sm it wraps under. */}
          <div className={vendor?.isFounder ? "flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap" : undefined}>
            <input
              id="business-name"
              className={`${fieldClasses} ${vendor?.isFounder ? "min-w-0 flex-1 basis-full sm:basis-auto" : ""}`}
              value={v.businessName}
              onChange={set("businessName")}
              required={!vendor}
            />
            {vendor?.isFounder && <FounderBadge founder why="Granted by Knotly. Permanent." />}
          </div>
        </div>
        <div className="block">
          <label htmlFor="what-you-do" className={labelClasses}>
            What you do
          </label>
          {locked ? (
            <>
              <div className="relative">
                <select id="what-you-do" className={`${fieldClasses} cursor-not-allowed bg-gray-50 pr-9 text-gray-700`} value={v.category} disabled>
                  <option value={v.category}>{categoryLabel(v.category)}</option>
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <LockIcon />
                </span>
              </div>
              {banner?.kind === "pending" ? (
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                    Change to {categoryLabel(banner.request.to_category)} requested · {ago(banner.request.created_at)}
                  </span>
                  <button
                    type="button"
                    className="text-gray-600 underline disabled:opacity-50"
                    disabled={cancelReq.pending}
                    onClick={() => cancelReq.run(() => cancelCategoryChangeAction({ requestId: banner.request.id }))}
                  >
                    Cancel request
                  </button>
                  {cancelReq.error && <span className="text-red-600">{cancelReq.error}</span>}
                </p>
              ) : (
                <button type="button" className="mt-1.5 text-xs font-medium text-violet-700 underline" onClick={() => setRequesting(true)}>
                  Request a change
                </button>
              )}
            </>
          ) : (
            <>
              <select id="what-you-do" className={fieldClasses} value={v.category} onChange={set("category")} required>
                <option value="">Choose a category</option>
                {VENDOR_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-gray-500">
                This decides which couples&apos; requests you get. You can&apos;t change it after you save.
              </p>
            </>
          )}
        </div>
        <MetroSelect
          metros={metros}
          value={v.metro}
          onChange={(metro) => setV((s) => ({ ...s, metro }))}
          helper="The main market you serve. Your home city and coverage miles decide which leads you get."
        />
        <label className="block">
          <span className={labelClasses}>Website</span>
          <input type="url" className={fieldClasses} value={v.website} onChange={set("website")} placeholder="https://" />
        </label>
        <label className="block">
          <span className={labelClasses}>Business phone</span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={25}
            className={fieldClasses}
            value={v.businessPhone}
            onChange={set("businessPhone")}
            placeholder="(704) 555-0100"
          />
        </label>
        <label className="block">
          <span className={labelClasses}>Business email</span>
          <input
            type="email"
            autoComplete="email"
            maxLength={254}
            className={fieldClasses}
            value={v.businessEmail}
            onChange={set("businessEmail")}
            placeholder={vendor?.loginEmail || "hello@yourbusiness.com"}
          />
        </label>
        <p className="-mt-2 text-xs text-gray-500 sm:col-span-2">
          🔒 Couples see your phone and email only after they open your estimate, so they can follow up.
          {vendor?.loginEmail ? ` With no business email, they see ${vendor.loginEmail}.` : ""}
        </p>
        <label className="block sm:col-span-2">
          <span className={labelClasses}>Bio</span>
          <textarea
            className={fieldClasses}
            rows={4}
            maxLength={1500}
            value={v.bio}
            onChange={set("bio")}
            placeholder="2-4 sentences in your own voice."
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" color="cyan" disabled={save.pending}>
            {save.pending ? "Saving…" : "Save"}
          </Button>
          <Status error={save.error} notice={save.notice} />
        </div>
      </form>

      {vendor && (
        <section className={`${panelClasses} p-6`}>
          <h2 className="text-base font-semibold">
            {vendor.published ? "You're live. Couples can find you." : "Not published yet"}
          </h2>
          {!vendor.published && missing.length > 0 && (
            <p className="mt-1 text-sm text-amber-800">Before you publish: {missing.join(", ")}.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              look={vendor.published ? "outline" : "primary"}
              disabled={publish.pending || (!vendor.published && missing.length > 0)}
              onClick={() => publish.run(() => publishAction({ publish: !vendor.published }))}
            >
              {vendor.published ? "Unpublish" : "Publish my listing"}
            </Button>
            {vendor.published && publicPath && (
              <a
                href={publicPath}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses("outline", "md")}
              >
                View public page ↗
              </a>
            )}
            <Status error={publish.error} notice="" />
          </div>
          {publicUrl && (
            <p className="mt-3 text-xs text-gray-500">
              {vendor.published ? (
                <>
                  Your public page, which search engines can find: <span className="break-all text-gray-700">{publicUrl}</span>
                </>
              ) : (
                "Your public page goes live, and search engines can find it, when you publish."
              )}
            </p>
          )}
        </section>
      )}

      {vendor && <Reviews reviews={vendor.reviews} clients={vendor.clients} requests={vendor.reviewRequests} />}
    </div>
  );
}

const ago = (iso: string) => {
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

/** A native <dialog> that opens and closes with `open` (same pattern as WeddingPartyBoard). */
function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  return ref;
}

const dialogClasses = "m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40";
const plural = (name: string) => (/s$/i.test(name) ? name : `${name}s`);

function ConfirmCategoryDialog({
  open,
  category,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  category: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useDialog(open);
  const name = category ? categoryLabel(category) : "";
  return (
    <dialog ref={ref} onClose={onCancel} aria-labelledby="confirm-category-title" className={dialogClasses}>
      <div className="space-y-4 p-6">
        <h2 id="confirm-category-title" className="text-lg font-semibold">
          Confirm: you&apos;re a {name}?
        </h2>
        <p className="text-sm text-gray-700">
          You&apos;ll get leads from couples looking for a {name.toLowerCase()}, and your public page will be listed under{" "}
          {plural(name)}. You can&apos;t change this yourself after saving.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" look="outline" onClick={onCancel} disabled={pending}>
            Go back
          </Button>
          <Button type="button" onClick={onConfirm} disabled={pending}>
            {pending ? "Saving…" : `Yes, I'm a ${name}`}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

function RequestChangeDialog({ open, current, onClose }: { open: boolean; current: string; onClose: () => void }) {
  const ref = useDialog(open);
  const send = useAction();
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="request-category-title" className={dialogClasses}>
      <form
        className="space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!to) return;
          send.run(
            () => requestCategoryChangeAction({ to: to as never, note: note.trim() || undefined }),
            () => {
              setTo("");
              setNote("");
              onClose();
            }
          );
        }}
      >
        <div>
          <h2 id="request-category-title" className="text-lg font-semibold">
            Request a change
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            You&apos;re listed as {categoryLabel(current)}. Knotly reviews your request, then unlocks the field so you can choose
            again.
          </p>
        </div>
        <label className="block">
          <span className={labelClasses}>What should it be?</span>
          <select className={fieldClasses} value={to} onChange={(e) => setTo(e.target.value)} required>
            <option value="">Choose a category</option>
            {VENDOR_CATEGORIES.filter((c) => c.slug !== current).map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClasses}>Anything we should know?</span>
          <textarea className={fieldClasses} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p className="text-xs text-gray-500">Lead fees already charged aren&apos;t refundable.</p>
        {send.error && (
          <p role="alert" className="text-sm text-red-600">
            {send.error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" look="outline" onClick={onClose} disabled={send.pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={send.pending || !to}>
            {send.pending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function Reviews({ reviews, clients, requests }: { reviews: Review[]; clients: Client[]; requests: SentRequest[] }) {
  const remove = useAction();
  return (
    <section id="reviews" className={`${panelClasses} scroll-mt-6 p-6`}>
      <h2 className="text-base font-semibold">Reviews ({reviews.length})</h2>
      <p className="mt-1 text-sm text-gray-600">
        Reviews come from your clients: ask them below and they write it themselves.
      </p>
      <ReviewRequests clients={clients} requests={requests} />
      {reviews.length > 0 && (
        <ul className="mt-4 space-y-3">
          {reviews.map((t) => (
            <li key={t.id} className="border-l-2 border-gray-200 pl-3 text-sm">
              <p className="line-clamp-3">&ldquo;{t.body}&rdquo;</p>
              <p className="mt-1 text-xs text-gray-500">
                {t.author_name}
                {t.rating ? ` · ${t.rating}★` : ""}
                {` · ${reviewBadge(t)}`}
                {!t.verified && (t.source ?? "vendor") === "vendor" && (
                  <button
                    type="button"
                    className="ml-3 text-red-600 underline disabled:opacity-50"
                    disabled={remove.pending}
                    onClick={() => remove.run(() => deleteReviewAction({ id: t.id }))}
                  >
                    Remove
                  </button>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {remove.error && <Status error={remove.error} notice="" />}
    </section>
  );
}

function Status({ error, notice }: { error: string; notice: string }) {
  if (error)
    return (
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    );
  return notice ? (
    <p role="status" className="text-sm text-emerald-700">
      {notice}
    </p>
  ) : null;
}
