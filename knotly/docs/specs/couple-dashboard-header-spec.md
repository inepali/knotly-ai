# Dashboard Header Spec (couple + vendor)

## Overview

Add a header bar to the top of the couple and vendor dashboards' main content area. It stays in place while the
page scrolls. The account details and actions move out of the sidebar and into it:

- **Left:** the avatar (photo, or initial fallback), the display name, and email below it. The display
  name is the full name for couples, and the business name (falling back to full name) for vendors.
  With no name, the email is the main line and the second line is hidden.
- **Right:** a **Messages** button (opens `/inbox`, with an unread count badge) and a **Sign out**
  button.

The sidebar keeps only the logo and navigation links. Because Messages moves to the header, it's removed
from the sidebar's Planning links.

Scope: the couple and vendor dashboards (`CoupleShell` and `VendorShell`, which also wrap `/inbox`).
The admin dashboard keeps its sidebar `AccountBlock` footer. `DashboardShell` gets an optional
`header` slot.

## Layout

| Region | Content | Behaviour |
|---|---|---|
| Sidebar | Logo + nav links | Unchanged, apart from the account footer and Messages link being removed |
| Header (new) | Avatar · name · email ⟷ Messages · Sign out | `sticky top-0`, white, bottom hairline, `z-20`, hidden when printing |
| Main | Page content | Scrolls under the header |

- The header uses `position: sticky` in the main column instead of an inner scroll container. That way
  window scrolling, scroll restoration on navigation, and in-page anchors keep working on every
  existing page.
- Height is about 64px. The name and email truncate before they push the buttons.
- On mobile, where the sidebar stacks above the content, the header sticks once the nav has scrolled
  away. Buttons collapse to icons below `sm`, with `aria-label`s.

## Components

- **`DashboardShell`** gets a new optional `header?: React.ReactNode` prop. When it's set, the shell renders
  it as the first child of the main column, above `{children}`. The main column becomes
  `flex flex-col` so the header spans its width, and the content keeps today's padding and `max-w-4xl`.
- **`DashboardHeader`** (new, client component) is in `src/components/dashboard/DashboardHeader.tsx`.
  - Props: `name`, `email`, `avatarUrl`, `unread`, `messagesHref`, plus the three server actions
    (`uploadAvatarAction`, `removeAvatarAction`, `signOutAction`). These are the same contract as
    `AccountBlock`.
  - Avatar: when you click it, a small menu opens with Change photo and Remove photo (Remove only shows
    when there is a photo). It reuses the square-crop and shrink upload from `AccountBlock`, which moves
    to the shared `src/components/dashboard/avatar-upload.ts`.
  - Messages: a `Link` to `/inbox`, marked `aria-current` when it's on `/inbox`, with a badge when
    `unread > 0` (capped at "99+").
  - Sign out: a `<form action={signOutAction}>` with a ghost button.
- **`AccountBlock`** stays for the admin sidebar, and imports the shared upload helper.

## Data

- Profile: `profiles.full_name, email, avatar_path` as `CoupleShell` already loads it. Nothing new is
  fetched.
- Unread count: the new `countUnread(sb, side)` (side = `couple` or `vendor`) in `src/lib/mailbox.ts` is a head-only count query on
  `messages` with the same rule as `isNew`: `read_at is null`, `status <> 'pending_approval'`, and the
  sender isn't on the viewer's own side. For vendors, their own automatic holding reply (sender `system`) isn't counted. It runs through the user's client, so RLS limits it to
  their threads. It's a single cheap query per render, and it doesn't load the whole mailbox.

## Requirements

- No schema changes or migrations.
- Keep the existing server actions (`signOutAction`, `uploadAvatarAction`, `removeAvatarAction`) and
  their role checks.
- Use the existing Tailwind palette (cyan accent, gray neutrals) to match `DashboardNav`.
- Accessibility: the header is a `<header>` landmark, the avatar menu works from the keyboard, and the
  badge has screen-reader text ("3 unread").

## Open questions

- Decided 2026-12-07: the vendor dashboard gets the same header, and its Messages sidebar link is removed.
- Live unread updates via Supabase Realtime are out of scope. The count refreshes on navigation.

## References

- Mockup reviewed in chat on 2026-12-07
- `src/components/dashboard/CoupleShell.tsx`, `DashboardShell.tsx`, `AccountBlock.tsx`
- `src/lib/mailbox.ts` (`isNew` rule)
- Supersedes the "User Profile Footer" section of `client-dashboard-nav-spec.md`
