// src/components/dashboard/DashboardHeader.tsx — the bar across the top of the main content area:
// avatar, name and email on the left; Messages and Sign out on the right. It stays put while the
// page scrolls (sticky inside the main column). Spec: docs/specs/couple-dashboard-header-spec.md
"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { NavIcon } from "./NavIcons";
import { AVATAR_ACCEPT, AVATAR_READ_ERROR, avatarFormData } from "./avatar-upload";

type Result = { ok: true } | { ok: false; error: string };

function LogoutIcon(props: React.ComponentPropsWithoutRef<"svg">) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2" />
      <path d="M9 12h12l-3-3m0 6 3-3" />
    </svg>
  );
}

export default function DashboardHeader({
  name,
  email,
  avatarUrl,
  unread,
  messagesHref = "/inbox",
  uploadAvatarAction,
  removeAvatarAction,
  signOutAction,
}: {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  unread: number;
  messagesHref?: string;
  uploadAvatarAction: (form: FormData) => Promise<Result>;
  removeAvatarAction: () => Promise<Result>;
  signOutAction: () => Promise<void>;
}) {
  const path = usePathname();
  const input = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  // No full name → the email is the main line and the second line is hidden.
  const primary = name?.trim() || email || "Your account";
  const secondary = name?.trim() ? email : null;
  const initial = primary.charAt(0).toUpperCase() || "?";
  const onMessages = path === messagesHref || path.startsWith(`${messagesHref}/`);

  // Close the avatar menu on an outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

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

  function remove() {
    setOpen(false);
    setError("");
    start(async () => {
      const r = await removeAvatarAction();
      if (!r.ok) setError(r.error);
    });
  }

  const menuItem = "block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none";

  return (
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur print:hidden">
      <div className="flex h-16 items-center justify-between gap-4 pr-4 pl-5 sm:pr-6">
        <div className="flex min-w-0 items-center gap-3">
          <div ref={menuRef} className="relative flex-none">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              disabled={pending}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label="Profile photo options"
              className="group relative block size-9 overflow-hidden rounded-full bg-cyan-100 text-sm font-semibold text-cyan-800 ring-1 ring-gray-900/10 focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:opacity-60"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already small
                <img src={avatarUrl} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center">{initial}</span>
              )}
              <span className="absolute inset-0 hidden items-center justify-center bg-gray-900/50 text-[10px] font-medium text-white group-hover:flex group-focus-visible:flex">
                Edit
              </span>
            </button>
            {open && (
              <div role="menu" className="absolute top-full left-0 z-30 mt-2 w-44 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                <button
                  type="button"
                  role="menuitem"
                  autoFocus
                  className={menuItem}
                  onClick={() => {
                    setOpen(false);
                    input.current?.click();
                  }}
                >
                  {avatarUrl ? "Change photo" : "Add photo"}
                </button>
                {avatarUrl && (
                  <button type="button" role="menuitem" className={menuItem} onClick={remove}>
                    Remove photo
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-gray-900">{pending ? "Saving…" : primary}</p>
            {secondary && <p className="truncate text-xs text-gray-500">{secondary}</p>}
            {error && (
              <p role="alert" className="truncate text-xs text-red-600">
                {error}
              </p>
            )}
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
        </div>

        <div className="flex flex-none items-center gap-2">
          <Link
            href={messagesHref}
            aria-current={onMessages ? "page" : undefined}
            aria-label={unread > 0 ? `Messages, ${unread} unread` : "Messages"}
            className={clsx(
              "flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors",
              onMessages ? "border-cyan-200 bg-cyan-50 text-cyan-800" : "border-gray-300 text-gray-700 hover:bg-gray-100"
            )}
          >
            <NavIcon name="message" className="h-[18px] w-[18px] flex-none" />
            <span className="hidden sm:inline">Messages</span>
            {unread > 0 && (
              <span aria-hidden="true" className="rounded-full bg-cyan-600 px-1.5 text-xs leading-5 font-semibold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <form action={signOutAction}>
            <button
              type="submit"
              aria-label="Sign out"
              className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
            >
              <LogoutIcon className="h-[18px] w-[18px] flex-none" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
