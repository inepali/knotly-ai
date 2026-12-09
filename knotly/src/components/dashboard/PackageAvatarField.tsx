// src/components/dashboard/PackageAvatarField.tsx — set, replace or remove a package's image.
// The browser keeps the centered square, shrinks it to 256px WebP (JPEG fallback), gets a one-time
// upload ticket, sends it to storage, then the server verifies and records it. Saves right away.
"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  removePackageAvatarAction,
  requestPackageAvatarUploadAction,
  setPackageAvatarAction,
} from "@/app/vendor/dashboard/actions";
import { PackageAvatar } from "@/components/vendor/Offer";
import { AVATAR_EDGE, AVATAR_MAX_BYTES, centerSquare } from "@/lib/package-avatar";
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES } from "@/lib/portfolio";
import { uploadWithTicket } from "@/lib/storage/client";

type Pkg = { id: string; name: string; price: number; avatar_path?: string | null; avatar_updated_at?: string | null };

/** The centered square at AVATAR_EDGE px; WebP, or JPEG where the browser can't make WebP. */
async function squareAvatar(bitmap: ImageBitmap) {
  const { sx, sy, side } = centerSquare(bitmap.width, bitmap.height);
  const edge = Math.min(AVATAR_EDGE, side);
  const canvas = document.createElement("canvas");
  canvas.width = edge;
  canvas.height = edge;
  canvas.getContext("2d")!.drawImage(bitmap, sx, sy, side, side, 0, 0, edge, edge);
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q));
  for (const q of [0.85, 0.7]) {
    let blob = await toBlob("image/webp", q);
    if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", q); // older Safari returns PNG for WebP
    if (blob && blob.size <= AVATAR_MAX_BYTES) return blob;
  }
  throw new Error("encode");
}

export default function PackageAvatarField({ pkg }: { pkg: Pkg }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const working = busy || pending;
  const hasImage = !!pkg.avatar_path;

  async function save(source: Blob) {
    setError("");
    setBusy(true);
    try {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(source);
      } catch {
        return setError("This browser can't read that image. Try saving it as a JPG first.");
      }
      let blob: Blob;
      try {
        blob = await squareAvatar(bitmap);
      } catch {
        return setError("Something went wrong preparing that image.");
      } finally {
        bitmap.close();
      }
      const t = await requestPackageAvatarUploadAction({
        packageId: pkg.id,
        contentType: blob.type as "image/webp" | "image/jpeg",
        bytes: blob.size,
      });
      if (!t.ok) return setError(t.error);
      const upErr = await uploadWithTicket(t.data.ticket, blob);
      if (upErr) return setError(upErr);
      const r = await setPackageAvatarAction({ packageId: pkg.id, path: t.data.path });
      if (!r.ok) return setError(r.error);
      start(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type) && !/\.(heic|heif)$/i.test(file.name)) return setError("Use a JPG, PNG, WebP or HEIC image.");
    if (file.size > MAX_UPLOAD_BYTES) return setError("That image is over 10 MB.");
    void save(file);
  }

  function remove() {
    if (!confirm(`Remove the image from "${pkg.name}"? The Knotly mark will show instead.`)) return;
    setError("");
    start(async () => {
      const r = await removePackageAvatarAction({ packageId: pkg.id });
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  return (
    <div className="sm:col-span-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={working}
          aria-label={hasImage ? `Replace image for ${pkg.name}` : `Add image for ${pkg.name}`}
          className={`flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-full disabled:opacity-50 ${
            hasImage ? "ring-1 ring-gray-900/10" : "border-2 border-dashed border-gray-300 bg-gray-50"
          }`}
        >
          {hasImage ? (
            <span className="[&>img]:h-14 [&>img]:w-14">
              <PackageAvatar pkg={pkg} />
            </span>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 text-gray-500">
              <path d="M12 16V4m0 0-4 4m4-4 4 4M5 20h14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <button type="button" className="font-medium text-cyan-700 underline disabled:opacity-50" disabled={working} onClick={() => fileInput.current?.click()}>
            {hasImage ? "Replace" : "Add image"}
          </button>
          {hasImage && (
            <button type="button" className="text-red-600 underline disabled:opacity-50" disabled={working} onClick={remove}>
              Remove
            </button>
          )}
          {working && <span className="text-gray-500">Saving…</span>}
        </div>
        <p className="w-full text-xs text-gray-500">
          Shown next to the package name. We keep the center square. No image shows the Knotly mark.
        </p>
      </div>
      <input ref={fileInput} type="file" accept={ACCEPTED_TYPES.join(",") + ",.heic,.heif"} className="hidden" onChange={onFile} />
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
