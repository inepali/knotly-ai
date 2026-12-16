// src/components/admin/blog/BlogEditor.tsx — Admin → Blog → edit one post (admin-blog-spec.md §4).
// Left: title, address, Markdown body with a small toolbar and Insert image. Right: Preview (the
// same renderer as the public page) and SEO (fields, live checks, Google snippet). Autosaves every
// 30 seconds while there are changes. Every confirm is an in-app dialog (README → Dialogs).
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  archivePostAction,
  confirmBlogImageAction,
  deletePostAction,
  publishPostAction,
  requestBlogUploadAction,
  savePostAction,
  unpublishPostAction,
  writePostWithAiAction,
} from "@/app/admin/blog/actions";
import { MarkdownBlocks } from "@/components/blog/Markdown";
import { StatusPill } from "@/components/admin/blog/BlogList";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { buttonClasses, checkClasses, fieldClasses, hintClasses, inlineLabelClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import {
  AUDIENCE_LABELS,
  BLOG_AUDIENCES,
  EDIT_MARK,
  SEO_LIMITS,
  blogDateTime,
  isoToNyLocal,
  nyLocalToIso,
  postPath,
  postStatus,
  postTitleTag,
  seoChecks,
  slugify,
  wasEverLive,
  type BlogAudience,
  type BlogPost,
} from "@/lib/blog";
import { parseMarkdown, readingMinutes } from "@/lib/markdown";
import { encodeImage } from "@/lib/image-encode";
import { mediaUrl } from "@/lib/storage/areas";
import { uploadWithTicket } from "@/lib/storage/client";
import { microsToUsd } from "@/lib/blog-ai";

const AUTOSAVE_MS = 30_000;
/** Blog images: long edge in pixels (spec: 1600 px WebP). */
const IMAGE_EDGE = 1600;

type Fields = {
  title: string;
  slug: string;
  seoTitle: string;
  description: string;
  keyword: string;
  audience: BlogAudience;
  body: string;
  coverPath: string | null;
  coverAlt: string;
  authorName: string;
};

const fieldsOf = (p: BlogPost): Fields => ({
  title: p.title,
  slug: p.slug,
  seoTitle: p.seo_title ?? "",
  description: p.description,
  keyword: p.primary_keyword ?? "",
  audience: p.audience,
  body: p.body_md,
  coverPath: p.cover_path,
  coverAlt: p.cover_alt ?? "",
  authorName: p.author_name,
});

/** Upload one picked photo into this post's folder; returns its storage path. */
async function uploadImage(postId: string, file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20_000_000) throw new Error("Use a JPG, PNG or WebP under 20 MB.");
  const img = await encodeImage(file, IMAGE_EDGE, 0.85);
  const t = await requestBlogUploadAction({ postId, contentType: img.blob.type, bytes: img.blob.size });
  if (!t.ok) throw new Error(t.error);
  const up = await uploadWithTicket(t.data.ticket, img.blob);
  if (up) throw new Error(up);
  return t.data.path;
}

// ---- toolbar --------------------------------------------------------------------------------

type Edit = (text: string, start: number, end: number) => { text: string; selStart: number; selEnd: number };

/** Wrap the selection (or a placeholder) in before/after. */
const wrap = (before: string, after: string, placeholder: string): Edit => (text, start, end) => {
  const sel = text.slice(start, end) || placeholder;
  return {
    text: text.slice(0, start) + before + sel + after + text.slice(end),
    selStart: start + before.length,
    selEnd: start + before.length + sel.length,
  };
};

/** Put a prefix at the start of each selected line ("## ", "- ", "> "). */
const linePrefix = (prefix: string | ((n: number) => string), placeholder: string): Edit => (text, start, end) => {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const chunk = text.slice(lineStart, end) || placeholder;
  const lines = chunk.split("\n").map((l, n) => (typeof prefix === "function" ? prefix(n) : prefix) + l.replace(/^(#{1,6}\s+|[-*]\s+|\d+\.\s+|>\s?)/, ""));
  const out = lines.join("\n");
  return { text: text.slice(0, lineStart) + out + text.slice(end || lineStart), selStart: lineStart, selEnd: lineStart + out.length };
};

/** Insert a block on its own line(s), with blank lines around it. */
const insertBlock = (block: string): Edit => (text, start) => {
  const pre = text.slice(0, start);
  const lead = !pre || pre.endsWith("\n\n") ? "" : pre.endsWith("\n") ? "\n" : "\n\n";
  const ins = `${lead}${block}\n\n`;
  return { text: pre + ins + text.slice(start), selStart: start + ins.length, selEnd: start + ins.length };
};

const TOOLS: { label: string; title: string; edit: Edit }[] = [
  { label: "H2", title: "Section heading (##)", edit: linePrefix("## ", "Section heading") },
  { label: "H3", title: "Sub-heading (###)", edit: linePrefix("### ", "Sub-heading") },
  { label: "B", title: "Bold", edit: wrap("**", "**", "bold text") },
  { label: "I", title: "Italic", edit: wrap("*", "*", "italic text") },
  { label: "Link", title: "Link: [text](/for-vendors)", edit: wrap("[", "](/for-vendors)", "link text") },
  { label: "• List", title: "Bulleted list", edit: linePrefix("- ", "List item") },
  { label: "1. List", title: "Numbered list", edit: linePrefix((n) => `${n + 1}. `, "List item") },
  { label: "Quote", title: "Quote", edit: linePrefix("> ", "Quote") },
  { label: "Table", title: "Table", edit: insertBlock("| Item | Typical cost |\n|---|---:|\n| Photographer | $0 |\n| DJ | $0 |") },
];

// ---- dialogs --------------------------------------------------------------------------------

function ImageDialog({ open, postId, onClose, onInsert }: { open: boolean; postId: string; onClose: () => void; onInsert: (md: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setFile(null);
      setAlt("");
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  async function insert() {
    if (!file) return setError("Pick a photo.");
    if (!alt.trim()) return setError("Describe the photo (alt text) — it helps Google and screen readers.");
    setBusy(true);
    setError("");
    try {
      const path = await uploadImage(postId, file);
      const c = await confirmBlogImageAction({ postId, path });
      if (!c.ok) throw new Error(c.error);
      onInsert(`![${alt.trim().replace(/[[\]]/g, "")}](${c.data.src})`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that image.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="img-title" className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <div className="space-y-4 px-6 pt-6 pb-2">
        <h2 id="img-title" className="text-lg font-semibold text-gray-900">
          Insert image
        </h2>
        <div>
          <label htmlFor="img-file" className={labelClasses}>
            Photo
          </label>
          <input id="img-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
          <p className={hintClasses}>Resized to {IMAGE_EDGE} px and saved as WebP.</p>
        </div>
        <div>
          <label htmlFor="img-alt" className={labelClasses}>
            Alt text
          </label>
          <input
            id="img-alt"
            className={fieldClasses}
            value={alt}
            maxLength={200}
            placeholder="Wedding photographer in Charlotte, NC – first look at Ballantyne Hotel"
            onChange={(e) => setAlt(e.target.value)}
          />
          <p className={hintClasses}>What the photo shows, plus the place if it helps.</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
        <button type="button" disabled={busy} className={buttonClasses("ghost", "md")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" disabled={busy} className={buttonClasses("primary", "md")} onClick={insert}>
          {busy ? "Uploading…" : "Insert"}
        </button>
      </div>
    </dialog>
  );
}

function ScheduleDialog({
  open,
  initial,
  onClose,
  onSchedule,
}: {
  open: boolean;
  initial: string;
  onClose: () => void;
  onSchedule: (iso: string) => Promise<string | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [local, setLocal] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setLocal(initial);
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open, initial]);

  async function go() {
    const iso = nyLocalToIso(local);
    if (!iso) return setError("Pick a date and time.");
    if (new Date(iso) <= new Date()) return setError("Pick a time in the future, or use Publish now.");
    setBusy(true);
    const err = await onSchedule(iso);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="sch-title" className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <div className="space-y-4 px-6 pt-6 pb-2">
        <h2 id="sch-title" className="text-lg font-semibold text-gray-900">
          Schedule post
        </h2>
        <div>
          <label htmlFor="sch-at" className={labelClasses}>
            Goes live at (New York time)
          </label>
          <input id="sch-at" type="datetime-local" className={fieldClasses} value={local} onChange={(e) => setLocal(e.target.value)} />
          <p className={hintClasses}>It appears on /blog and in the sitemap within a few minutes of this time. Mondays at 8:00 AM work well.</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
        <button type="button" disabled={busy} className={buttonClasses("ghost", "md")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" disabled={busy} className={buttonClasses("primary", "md")} onClick={go}>
          {busy ? "Scheduling…" : "Schedule"}
        </button>
      </div>
    </dialog>
  );
}

function AiDialog({
  open,
  title,
  keyword,
  audience,
  replacing,
  onClose,
  onWrite,
}: {
  open: boolean;
  title: string;
  keyword: string;
  audience: BlogAudience;
  replacing: boolean;
  onClose: () => void;
  onWrite: (notes: string) => Promise<string | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const missing = title.trim().length < 5 ? "Add a title first." : keyword.trim().length < 3 ? "Add a main keyword first (SEO tab)." : "";

  async function go() {
    setBusy(true);
    setError("");
    const err = await onWrite(notes);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <dialog ref={ref} onClose={() => !busy && onClose()} onCancel={(e) => busy && e.preventDefault()} aria-labelledby="ai-title" className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <div className="space-y-4 px-6 pt-6 pb-2">
        <h2 id="ai-title" className="text-lg font-semibold text-gray-900">
          Write with AI
        </h2>
        <p className="text-sm text-gray-600">
          Claude Haiku writes a first draft (about 1,200 words) from the title and main keyword. It adds “{EDIT_MARK} Add your own example” notes where your real stories
          belong. Nothing is saved until you save.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-gray-50 p-3 text-sm ring-1 ring-gray-200">
          <dt className="text-gray-500">Title</dt>
          <dd className="text-gray-900">{title || "—"}</dd>
          <dt className="text-gray-500">Keyword</dt>
          <dd className="text-gray-900">{keyword || "—"}</dd>
          <dt className="text-gray-500">For</dt>
          <dd className="text-gray-900">{AUDIENCE_LABELS[audience]}</dd>
        </dl>
        <div>
          <label htmlFor="ai-notes" className={labelClasses}>
            Notes for the writer <span className="font-normal text-gray-500">(optional)</span>
          </label>
          <textarea
            id="ai-notes"
            className={fieldClasses}
            rows={4}
            maxLength={1500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Points to cover, tone, who it's for… e.g. focus on venues in Ballantyne and Lake Norman; mention styled shoots; friendly, not salesy."
          />
        </div>
        {replacing && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">This replaces the current post text, SEO title and description. “Undo AI draft” puts them back.</p>}
        {(error || missing) && (
          <p role="alert" className="text-sm text-red-700">
            {error || missing}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
        <button type="button" disabled={busy} className={buttonClasses("ghost", "md")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" disabled={busy || !!missing} className={buttonClasses("primary", "md")} onClick={go}>
          {busy ? "Writing… (about 30 seconds)" : "Write draft"}
        </button>
      </div>
    </dialog>
  );
}

/** Next Monday 8:00 AM New York, as a datetime-local value. */
function nextMondayMorning(now: Date) {
  const local = isoToNyLocal(now.toISOString());
  const d = new Date(`${local.slice(0, 10)}T12:00:00Z`);
  const add = ((8 - d.getUTCDay()) % 7) || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return `${d.toISOString().slice(0, 10)}T08:00`;
}

// ---- editor ---------------------------------------------------------------------------------

export default function BlogEditor({ post, isOwner, nowIso, site }: { post: BlogPost; isOwner: boolean; nowIso: string; site: string }) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [f, setF] = useState<Fields>(() => fieldsOf(post));
  const [dirty, setDirty] = useState(false);
  const [slugTouched, setSlugTouched] = useState(() => post.slug !== slugify(post.title));
  const [meaningful, setMeaningful] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"preview" | "seo">("seo");
  const [imgOpen, setImgOpen] = useState(false);
  const [schOpen, setSchOpen] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  /** When "Run SEO check" was last pressed (the checks also update as you type). */
  const [auditAt, setAuditAt] = useState<Date | null>(null);
  const [aiNote, setAiNote] = useState("");
  /** The fields before the last AI draft, for Undo (until the note is dismissed; undo after an
   *  autosave just puts the old text back, and the next save stores it). */
  const [beforeAi, setBeforeAi] = useState<Pick<Fields, "body" | "seoTitle" | "description"> | null>(null);
  const [pending, start] = useTransition();
  const body = useRef<HTMLTextAreaElement>(null);

  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const status = postStatus(post, now);
  const everLive = wasEverLive(post, now);
  const isLive = status === "live";
  const canDelete = !everLive || isOwner;

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => {
    setF((prev) => ({ ...prev, [k]: v }));
    setDirty(true);
  };

  const blocks = useMemo(() => parseMarkdown(f.body), [f.body]);
  const checks = useMemo(
    () =>
      // auditAt: "Run SEO check" recomputes from the fields as they are right now.
      auditAt === undefined
        ? []
        : seoChecks(
        { title: f.title, seo_title: f.seoTitle, description: f.description, primary_keyword: f.keyword, body_md: f.body, slug: f.slug, cover_path: f.coverPath, cover_alt: f.coverAlt },
        blocks
      ),
    [f, blocks, auditAt]
  );
  const passed = checks.filter((c) => c.ok).length;

  // Saving: the latest fields, never two saves at once.
  const latest = useRef(f);
  useEffect(() => {
    latest.current = f;
  }, [f]);
  const savingRef = useRef(false);
  const save = useCallback(
    async (opts: { meaningfulUpdate?: boolean } = {}): Promise<boolean> => {
      if (savingRef.current) return false;
      savingRef.current = true;
      setSaving(true);
      setError("");
      const x = latest.current;
      const r = await savePostAction({
        id: post.id,
        title: x.title,
        slug: x.slug,
        seoTitle: x.seoTitle,
        description: x.description,
        primaryKeyword: x.keyword,
        audience: x.audience,
        bodyMd: x.body,
        coverPath: x.coverPath,
        coverAlt: x.coverAlt,
        authorName: x.authorName,
        meaningfulUpdate: !!opts.meaningfulUpdate,
      });
      savingRef.current = false;
      setSaving(false);
      if (!r.ok) {
        setError(r.error.replace(/^slug: /, "Address: "));
        return false;
      }
      // Only clear "unsaved" if nothing changed while the save was on its way.
      if (latest.current === x) setDirty(false);
      setSavedAt(new Date());
      return true;
    },
    [post.id]
  );

  // Autosave every 30 s while there are changes (not a live post: those save on purpose).
  useEffect(() => {
    if (!dirty || isLive) return;
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [dirty, f, isLive, save]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function applyEdit(edit: (text: string, s: number, e: number) => { text: string; selStart: number; selEnd: number }) {
    const el = body.current;
    const s = el?.selectionStart ?? f.body.length;
    const e = el?.selectionEnd ?? f.body.length;
    const r = edit(f.body, s, e);
    set("body", r.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.selStart, r.selEnd);
    });
  }

  const insertAtCursor = (md: string) =>
    applyEdit((text, s) => {
      const pre = text.slice(0, s);
      const lead = !pre || pre.endsWith("\n\n") ? "" : pre.endsWith("\n") ? "\n" : "\n\n";
      const ins = `${lead}${md}\n\n`;
      return { text: pre + ins + text.slice(s), selStart: s + ins.length, selEnd: s + ins.length };
    });

  async function pickCover(file: File) {
    setCoverBusy(true);
    setError("");
    try {
      set("coverPath", await uploadImage(post.id, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload the cover.");
    } finally {
      setCoverBusy(false);
    }
  }

  async function writeWithAi(notes: string): Promise<string | null> {
    const r = await writePostWithAiAction({ postId: post.id, title: f.title, keyword: f.keyword, audience: f.audience, notes });
    if (!r.ok) return r.error;
    setBeforeAi({ body: f.body, seoTitle: f.seoTitle, description: f.description });
    // Keep the current SEO title / description if the AI didn't give one.
    setF((prev) => ({ ...prev, body: r.body, seoTitle: r.seoTitle || prev.seoTitle, description: r.description || prev.description }));
    setDirty(true);
    setTab("preview");
    setAiNote(
      `Draft written${r.costMicros != null ? ` for ${microsToUsd(r.costMicros)}` : ""} (${microsToUsd(r.spentMicros)} of ${microsToUsd(r.budgetMicros)} used this month). Read it, replace the ${EDIT_MARK} notes with your own examples, then save.`
    );
    return null;
  }

  function undoAi() {
    if (!beforeAi) return;
    setF((prev) => ({ ...prev, ...beforeAi }));
    setDirty(true);
    setBeforeAi(null);
    setAiNote("");
  }

  // ---- status actions ----
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (!r.ok) return setError(r.error);
      after?.();
      router.refresh();
    });

  async function publishNow() {
    const warn = checks.filter((c) => !c.ok);
    const ok = await confirm({
      title: isLive ? "Update the live post?" : "Publish this post now?",
      message: (
        <>
          It goes live at <span className="font-mono">{site}{postPath(f.slug)}</span>.
          {warn.length > 0 && (
            <span className="mt-2 block text-amber-800">
              {warn.length} SEO check{warn.length > 1 ? "s" : ""} still {warn.length > 1 ? "need" : "needs"} attention. You can publish anyway.
            </span>
          )}
        </>
      ),
      confirmLabel: "Publish now",
    });
    if (!ok) return;
    if (dirty && !(await save())) return;
    run(() => publishPostAction(post.id, null));
  }

  async function schedule(iso: string) {
    if (dirty && !(await save())) return "Save failed: fix the problem shown, then schedule.";
    const r = await publishPostAction(post.id, iso);
    if (!r.ok) return r.error;
    router.refresh();
    return null;
  }

  async function unpublish() {
    const ok = await confirm({
      title: isLive ? "Take this post down?" : "Cancel the schedule?",
      message: isLive ? "It goes back to a draft and its page shows “not found” until you publish it again." : "It goes back to a draft.",
      confirmLabel: isLive ? "Unpublish" : "Back to draft",
      tone: isLive ? "danger" : "default",
    });
    if (ok) run(() => unpublishPostAction(post.id));
  }

  async function archive() {
    const ok = await confirm({
      title: "Archive this post?",
      message: "It's hidden from the blog but kept here. You can move it back to drafts later.",
      confirmLabel: "Archive",
      tone: isLive ? "danger" : "default",
    });
    if (ok) run(() => archivePostAction(post.id));
  }

  async function remove() {
    const ok = await confirm({
      title: "Delete this post for good?",
      message: everLive
        ? "It has been live, so links to it from Google and other sites will break. Archiving is usually better."
        : "The post and its uploaded images are deleted. This can't be undone.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (ok) run(() => deletePostAction(post.id), () => router.push("/admin/blog"));
  }

  const titleTag = postTitleTag({ title: f.title, seo_title: f.seoTitle });
  const minutes = blocks.length ? readingMinutes(blocks) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/blog" className="text-sm text-gray-600 hover:text-gray-900">
          ← Blog
        </Link>
        <StatusPill status={status} />
        <span className="text-sm text-gray-600">
          {status === "live" && post.publish_at && <>Live since {blogDateTime(post.publish_at)}</>}
          {status === "scheduled" && post.publish_at && <>Goes live {blogDateTime(post.publish_at)}</>}
        </span>
        {isLive && (
          <a href={postPath(post.slug)} target="_blank" rel="noopener" className="text-sm font-medium text-cyan-700 hover:underline">
            View post ↗
          </a>
        )}
        <span className="ml-auto text-xs text-gray-500" aria-live="polite">
          {saving ? "Saving…" : dirty ? (isLive ? "Unsaved changes" : "Unsaved changes · autosaves in 30 s") : savedAt ? `Saved ${savedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          {error}
        </p>
      )}

      {aiNote && (
        <div role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-violet-50 px-4 py-3 text-sm text-violet-900 ring-1 ring-violet-200">
          <span className="flex-1">{aiNote}</span>
          {beforeAi && (
            <button type="button" className={buttonClasses("outline", "sm")} onClick={undoAi}>
              Undo AI draft
            </button>
          )}
          <button
            type="button"
            className="text-violet-700 hover:underline"
            onClick={() => {
              setAiNote("");
              setBeforeAi(null);
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* ---- writing ---- */}
        <div className={`${panelClasses} space-y-5 p-5`}>
          <div>
            <label htmlFor="pe-title" className={labelClasses}>
              Title (the H1)
            </label>
            <input
              id="pe-title"
              className={`${fieldClasses} font-display text-lg`}
              value={f.title}
              maxLength={120}
              onChange={(e) => {
                set("title", e.target.value);
                if (!slugTouched && !everLive) set("slug", slugify(e.target.value));
              }}
            />
          </div>
          <div>
            <label htmlFor="pe-slug" className={labelClasses}>
              Address
            </label>
            <div className="flex items-center gap-1 text-sm text-gray-500">
              <span className="whitespace-nowrap">{site}/blog/</span>
              <input
                id="pe-slug"
                className={`${fieldClasses} font-mono`}
                value={f.slug}
                maxLength={80}
                onChange={(e) => {
                  set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                  setSlugTouched(true);
                }}
                onBlur={() => set("slug", slugify(f.slug) || slugify(f.title))}
              />
            </div>
            {everLive && f.slug !== post.slug && (
              <p className="mt-1 text-xs text-amber-800">This post has been live: the old address will redirect to the new one.</p>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label htmlFor="pe-body" className={labelClasses}>
                Post (Markdown)
              </label>
              <span className="mb-1.5 text-xs text-gray-500">{minutes ? `${minutes} min read` : ""}</span>
            </div>
            <div role="toolbar" aria-label="Formatting" className="mb-2 flex flex-wrap gap-1">
              {TOOLS.map((t) => (
                <button key={t.label} type="button" title={t.title} onClick={() => applyEdit(t.edit)} className={buttonClasses("outline", "sm")}>
                  {t.label}
                </button>
              ))}
              <button type="button" onClick={() => setImgOpen(true)} className={buttonClasses("soft", "sm")}>
                Insert image
              </button>
              <button type="button" onClick={() => setAiOpen(true)} className={buttonClasses("secondary", "sm")}>
                ✨ Write with AI
              </button>
            </div>
            <textarea
              id="pe-body"
              ref={body}
              className={`${fieldClasses} min-h-[28rem] font-mono text-sm leading-6`}
              value={f.body}
              onChange={(e) => set("body", e.target.value)}
              onBlur={() => dirty && !isLive && void save()}
              placeholder={"Start with a paragraph that uses your main keyword in the first sentence.\n\n## First section\n\nText… Link to [vendor leads](/for-vendors)."}
            />
            <p className={hintClasses}>
              ## for sections, ### for sub-sections, **bold**, *italic*, [link](/page), - lists. HTML isn&apos;t allowed. The title above is the only H1.
            </p>
          </div>
        </div>

        {/* ---- preview / SEO ---- */}
        <div className={`${panelClasses} p-5`}>
          <div role="tablist" aria-label="Preview and SEO" className="flex gap-1 border-b border-gray-200">
            {(["seo", "preview"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-cyan-700 text-cyan-800" : "border-transparent text-gray-600 hover:text-gray-900"}`}
              >
                {t === "seo" ? `SEO · ${passed}/${checks.length}` : "Preview"}
              </button>
            ))}
          </div>

          {tab === "preview" ? (
            <article className="mt-4 max-h-[48rem] overflow-y-auto pr-1">
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-gray-900">{f.title || "Untitled"}</h1>
              <p className="mt-2 text-sm text-gray-500">
                {f.authorName} · {minutes || 1} min read
              </p>
              {f.coverPath && (
                // eslint-disable-next-line @next/next/no-img-element -- admin preview of an upload
                <img src={mediaUrl("sites", f.coverPath)} alt={f.coverAlt} className="mt-5 aspect-[1200/630] w-full rounded-2xl object-cover" />
              )}
              <MarkdownBlocks blocks={blocks} />
            </article>
          ) : (
            <div className="mt-4 space-y-5">
              <div className="rounded-xl bg-gray-50 p-4 ring-1 ring-gray-200">
                <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Google preview</p>
                <p className="mt-2 truncate text-sm text-gray-600">
                  {site} › blog › {f.slug}
                </p>
                <p className="truncate text-lg text-[#1a0dab]">{titleTag}</p>
                <p className="line-clamp-2 text-sm text-gray-700">{f.description || "Add a description: this is the text under the title in Google."}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium text-gray-900">
                  SEO checks: {passed}/{checks.length} passed
                </p>
                <button
                  type="button"
                  className={buttonClasses("outline", "sm")}
                  onClick={() => {
                    setF((prev) => ({ ...prev, body: body.current?.value ?? prev.body }));
                    setAuditAt(new Date());
                  }}
                >
                  ↻ Run SEO check
                </button>
                {auditAt && (
                  <span className="text-xs text-gray-500" aria-live="polite">
                    Checked {auditAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
                  </span>
                )}
              </div>
              <ul className="space-y-1.5" aria-label="SEO checks">
                {checks.map((c) => (
                  <li key={c.id} className="flex gap-2 text-sm">
                    <span aria-hidden="true" className={c.ok ? "text-emerald-600" : "text-amber-600"}>
                      {c.ok ? "✓" : "⚠"}
                    </span>
                    <span className={c.ok ? "text-gray-700" : "text-gray-900"}>
                      {c.label}
                      {!c.ok && c.hint && <span className="block text-xs text-gray-500">{c.hint}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-500">Warnings only: you can publish with any of these open.</p>

              <div>
                <label htmlFor="pe-kw" className={labelClasses}>
                  Main keyword
                </label>
                <input
                  id="pe-kw"
                  className={fieldClasses}
                  value={f.keyword}
                  maxLength={80}
                  placeholder="how to get wedding clients"
                  onChange={(e) => set("keyword", e.target.value)}
                />
                <p className={hintClasses}>
                  One phrase people search for. If you list several, separate them with commas: the first is the main keyword the checks look for, the rest are
                  supporting.
                </p>
              </div>
              <div>
                <label htmlFor="pe-seo" className={labelClasses}>
                  SEO title <span className="font-normal text-gray-500">(optional)</span>
                </label>
                <input id="pe-seo" className={fieldClasses} value={f.seoTitle} maxLength={70} placeholder={f.title} onChange={(e) => set("seoTitle", e.target.value)} />
                <p className={hintClasses}>Used in Google instead of the title when set. {(f.seoTitle || f.title).length}/{SEO_LIMITS.titleMax}</p>
              </div>
              <div>
                <label htmlFor="pe-desc" className={labelClasses}>
                  Description
                </label>
                <textarea id="pe-desc" className={fieldClasses} rows={3} value={f.description} maxLength={200} onChange={(e) => set("description", e.target.value)} />
                <p className={hintClasses}>
                  Google snippet and blog card. {f.description.trim().length} characters (aim for {SEO_LIMITS.descMin}–{SEO_LIMITS.descMax}).
                </p>
              </div>
              <fieldset>
                <legend className={labelClasses}>Written for</legend>
                <div className="flex flex-wrap gap-4">
                  {BLOG_AUDIENCES.map((a) => (
                    <label key={a} className={inlineLabelClasses}>
                      <input type="radio" name="pe-aud" checked={f.audience === a} onChange={() => set("audience", a)} className="size-4 border-gray-400 text-cyan-700 focus:ring-cyan-700" />
                      {AUDIENCE_LABELS[a]}
                    </label>
                  ))}
                </div>
                <p className={hintClasses}>Picks the sign-up box at the end of the post.</p>
              </fieldset>
              <div>
                <p className={labelClasses}>Cover image</p>
                <div className="flex flex-wrap items-center gap-3">
                  {f.coverPath ? (
                    // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail of an upload
                    <img src={mediaUrl("sites", f.coverPath)} alt="" className="h-16 w-28 rounded object-cover ring-1 ring-gray-200" />
                  ) : (
                    <span className="flex h-16 w-28 items-center justify-center rounded bg-gray-50 text-xs text-gray-500 ring-1 ring-gray-200">None</span>
                  )}
                  <label className={buttonClasses("outline", "sm")}>
                    {coverBusy ? "Uploading…" : f.coverPath ? "Replace" : "Upload"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={coverBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void pickCover(file);
                      }}
                    />
                  </label>
                  {f.coverPath && (
                    <button type="button" className={buttonClasses("ghost", "sm")} onClick={() => set("coverPath", null)}>
                      Remove
                    </button>
                  )}
                </div>
                <p className={hintClasses}>Shown on the blog card and when the post is shared. Landscape works best (1200×630).</p>
                {f.coverPath && (
                  <input className={`${fieldClasses} mt-2`} value={f.coverAlt} maxLength={200} placeholder="Cover alt text: what the photo shows" onChange={(e) => set("coverAlt", e.target.value)} aria-label="Cover alt text" />
                )}
              </div>
              <div>
                <label htmlFor="pe-author" className={labelClasses}>
                  Author
                </label>
                <input id="pe-author" className={fieldClasses} value={f.authorName} maxLength={80} onChange={(e) => set("authorName", e.target.value)} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ---- actions ---- */}
      <div className={`${panelClasses} sticky bottom-0 mt-6 flex flex-wrap items-center gap-3 px-5 py-4`}>
        {isLive ? (
          <>
            <label className={inlineLabelClasses}>
              <input type="checkbox" className={checkClasses} checked={meaningful} onChange={(e) => setMeaningful(e.target.checked)} />
              This is a meaningful update (shows an “Updated” date)
            </label>
            <button type="button" disabled={saving || pending || !dirty} className={buttonClasses("primary", "md")} onClick={() => void save({ meaningfulUpdate: meaningful }).then((ok) => ok && setMeaningful(false))}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={saving || pending} className={buttonClasses("outline", "md")} onClick={() => void save()}>
              {saving ? "Saving…" : "Save draft"}
            </button>
            <button type="button" disabled={saving || pending} className={buttonClasses("primary", "md")} onClick={() => void publishNow()}>
              Publish now
            </button>
            <button type="button" disabled={saving || pending} className={buttonClasses("soft", "md")} onClick={() => setSchOpen(true)}>
              {status === "scheduled" ? "Change time…" : "Schedule…"}
            </button>
          </>
        )}
        <span className="ml-auto flex flex-wrap gap-2">
          {(status === "live" || status === "scheduled") && (
            <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={() => void unpublish()}>
              {isLive ? "Unpublish" : "Back to draft"}
            </button>
          )}
          {status === "archived" ? (
            <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={() => run(() => unpublishPostAction(post.id))}>
              Move to drafts
            </button>
          ) : (
            <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={() => void archive()}>
              Archive
            </button>
          )}
          {canDelete ? (
            <button type="button" disabled={pending} className={buttonClasses("dangerOutline", "md")} onClick={() => void remove()}>
              Delete
            </button>
          ) : (
            <span className="self-center text-xs text-gray-500">Only an owner can delete a post that has been live.</span>
          )}
        </span>
      </div>

      <AiDialog
        open={aiOpen}
        title={f.title}
        keyword={f.keyword}
        audience={f.audience}
        replacing={f.body.trim().length > 0}
        onClose={() => setAiOpen(false)}
        onWrite={writeWithAi}
      />
      <ImageDialog open={imgOpen} postId={post.id} onClose={() => setImgOpen(false)} onInsert={insertAtCursor} />
      <ScheduleDialog
        open={schOpen}
        initial={post.publish_at && status === "scheduled" ? isoToNyLocal(post.publish_at) : nextMondayMorning(now)}
        onClose={() => setSchOpen(false)}
        onSchedule={schedule}
      />
      {confirmDialog}
    </div>
  );
}
