// src/components/dashboard/AccountBlock.tsx — bottom of a dashboard sidebar: profile photo
// (click to change), name, and Sign out.
"use client";
import { useRef, useState, useTransition } from "react";
import { AVATAR_ACCEPT, AVATAR_READ_ERROR, avatarFormData } from "./avatar-upload";

type Result = { ok: true } | { ok: false; error: string };

// The three server actions come from the caller (the couple's or the vendor's own), so each side
// checks its own role.
export default function AccountBlock({
  name,
  avatarUrl,
  uploadAvatarAction,
  removeAvatarAction,
  signOutAction,
}: {
  name: string;
  avatarUrl: string | null;
  uploadAvatarAction: (form: FormData) => Promise<Result>;
  removeAvatarAction: () => Promise<Result>;
  signOutAction: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    start(async () => {
      try {
        const r = await uploadAvatarAction(await avatarFormData(file));
        if (!r.ok) setError(r.error);
      } catch {
        setError(AVATAR_READ_ERROR);
      }
    });
  }

  return (
    <div className="border-t border-gray-200 pt-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={pending}
          aria-label="Change profile photo"
          className="group relative size-10 flex-none overflow-hidden rounded-full bg-cyan-100 text-sm font-semibold text-cyan-800 ring-1 ring-gray-900/10 focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:opacity-60"
        >
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already small
            <img src={avatarUrl} alt="" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center">{name.trim().charAt(0).toUpperCase() || "?"}</span>
          )}
          <span className="absolute inset-0 hidden items-center justify-center bg-gray-900/50 text-[10px] font-medium text-white group-hover:flex group-focus-visible:flex">
            Edit
          </span>
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-900">{name}</p>
          <p className="text-xs text-gray-500">
            {pending ? (
              "Saving…"
            ) : (
              <>
                <button type="button" className="underline hover:text-gray-700" onClick={() => input.current?.click()}>
                  {avatarUrl ? "Change photo" : "Add photo"}
                </button>
                {avatarUrl && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="underline hover:text-gray-700"
                      onClick={() =>
                        start(async () => {
                          setError("");
                          const r = await removeAvatarAction();
                          if (!r.ok) setError(r.error);
                        })
                      }
                    >
                      Remove
                    </button>
                  </>
                )}
              </>
            )}
          </p>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={AVATAR_ACCEPT}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = ""; // allow choosing the same file again
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}
      <form action={signOutAction} className="mt-3">
        <button
          type="submit"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
