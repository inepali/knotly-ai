// src/components/website/WebsiteEditor.tsx — edit the wedding website: address, theme, sections,
// photos, password, search engines, publish.
"use client";
import { useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  applyTraditionsAction,
  checkSlugAction,
  publishSiteAction,
  saveSiteAction,
  setSitePasswordAction,
} from "@/app/client/dashboard/actions";
import type { loadSiteEditor } from "@/lib/actions/website";
import { ADDON_SECTIONS, SECTION_LABELS, type Section } from "@/lib/wedding-site";
import { mediaUrl } from "@/lib/storage/areas";
import type { TemplateChoice } from "@/lib/site-template-choices";
import { offeredPacks } from "@/lib/site-traditions";
import SectionFields from "./SectionFields";
import SitePhotos from "./SitePhotos";

type Data = Extract<Awaited<ReturnType<typeof loadSiteEditor>>, { ok: true }>["data"];

const ADDON_NAMES: Record<string, string> = { rsvp: "RSVP", registry: "Gift Registry", photo_share: "Photo Sharing" };

export default function WebsiteEditor({ data, baseUrl }: { data: Data; baseUrl: string }) {
  const { site } = data;
  const save = useAction();
  const slugCheck = useAction();
  const pub = useAction();
  const pw = useAction();
  const [slug, setSlug] = useState(site.slug);
  const [title, setTitle] = useState(site.title);
  const [templateId, setTemplateId] = useState<string | null>(site.templateId);
  const [palette, setPalette] = useState<string | null>(site.palette);
  // A new site starts with the chosen template's sections, until the couple edits them.
  const [sectionsEdited, setSectionsEdited] = useState(site.exists);
  const [indexable, setIndexable] = useState(site.indexable);
  const [sections, setSections] = useState<Section[]>(site.sections);
  const [open, setOpen] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [dirty, setDirty] = useState(!site.exists);
  // Starting fresh with a new design also clears the traditions added for the old one.
  const [freshStart, setFreshStart] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const touch =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setDirty(true);
    };
  const editSections = (next: Section[]) => {
    setSectionsEdited(true);
    touch(setSections)(next);
  };
  const setSection = (i: number, s: Section) => editSections(sections.map((x, j) => (j === i ? s : x)));
  const chooseTemplate = async (t: TemplateChoice) => {
    if (t.id === templateId) return;
    setTemplateId(t.id);
    setPalette(null);
    setDirty(true);
    if (!site.exists && !sectionsEdited) {
      setSections(t.starterSections);
      return;
    }
    // Back to the saved design: back to the saved sections, nothing to ask.
    if (t.id === site.templateId) {
      setSections(site.sections);
      setFreshStart(false);
      return;
    }
    const fresh = await confirm({
      title: `Start fresh with ${t.name}?`,
      message: (
        <>
          <p>
            Your sections (story, travel, FAQ, &ldquo;Our traditions&rdquo; and the rest) will be replaced with {t.name}&apos;s
            starting layout when you save. Events added by your old design&apos;s traditions are removed too, unless a
            guest has already replied to one. Your own events, guests and photos stay as they are.
          </p>
          <p className="mt-2">Or keep your sections and only change the look.</p>
        </>
      ),
      confirmLabel: "Start fresh",
      cancelLabel: "Keep my sections",
      tone: "danger",
    });
    setSections(fresh ? t.starterSections : site.sections);
    setSectionsEdited(fresh ? false : sectionsEdited);
    setFreshStart(fresh);
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= sections.length) return;
    const next = [...sections];
    [next[i], next[j]] = [next[j], next[i]];
    editSections(next);
  };
  const url = `${baseUrl}${site.slug}`;
  const published = !!site.publishedAt;

  return (
    <div className="mt-6 space-y-6">
      {site.exists && (
        <section className={`${panelClasses} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <div className="text-sm">
            <p className="font-semibold">{published ? "Your site is live" : "Not published yet"}</p>
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-cyan-700 underline">
              {url.replace(/^https?:\/\//, "")}
            </a>
            {published && !site.indexable && <p className="text-xs text-gray-500">Only people with the link can find it.</p>}
          </div>
          <div className="flex items-center gap-2">
            {published && (
              <Button variant="outline" color="gray" href={url} target="_blank" rel="noopener noreferrer">
                View site
              </Button>
            )}
            <Button
              type="button"
              look={published ? "outline" : "primary"}
              disabled={pub.pending || dirty}
              title={dirty ? "Save your changes first" : undefined}
              onClick={() => pub.run(() => publishSiteAction({ published: !published }))}
            >
              {published ? "Unpublish" : "Publish"}
            </Button>
          </div>
          {pub.error && <p role="alert" className="w-full text-sm text-red-600">{pub.error}</p>}
        </section>
      )}

      <section className={`${panelClasses} space-y-4 p-5`}>
        <h2 className="text-base font-semibold">Basics</h2>
        <label className="block text-sm">
          Web address
          <div className="mt-1 flex items-center gap-2">
            <span className="text-gray-500">{baseUrl.replace(/^https?:\/\//, "")}</span>
            <input
              className={`${fieldClasses} max-w-xs`}
              value={slug}
              onChange={(e) => touch(setSlug)(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              onBlur={() => slug !== site.slug && slugCheck.run(() => checkSlugAction(slug), undefined, "Available ✓")}
            />
          </div>
          {(slugCheck.error || slugCheck.notice) && (
            <span className={clsx("mt-1 block text-xs", slugCheck.error ? "text-red-600" : "text-emerald-700")}>
              {slugCheck.error || slugCheck.notice}
            </span>
          )}
          {site.exists && published && slug !== site.slug && (
            <span className="mt-1 block text-xs text-amber-700">Changing the address breaks links you&apos;ve already shared.</span>
          )}
        </label>
        <label className="block text-sm">
          Title
          <input className={`${fieldClasses} mt-1 max-w-md`} placeholder={data.partnerNames ?? "Priya & Sam"} value={title} onChange={(e) => touch(setTitle)(e.target.value)} />
        </label>
        <TemplatePicker
          templates={data.templates}
          templateId={templateId}
          palette={palette}
          onTemplate={(t) => void chooseTemplate(t)}
          onPalette={(k) => touch(setPalette)(k)}
        />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={indexable} onChange={(e) => touch(setIndexable)(e.target.checked)} />
          <span>
            Let search engines show my site
            <span className="block text-xs text-gray-500">Off by default. Password-protected sites are never shown in search.</span>
          </span>
        </label>
      </section>

      <TraditionsPanel
        key={templateId ?? "none"}
        template={data.templates.find((t) => t.id === templateId) ?? null}
        savedTemplateId={site.exists ? site.templateId : null}
        packs={data.packs}
        applied={site.traditions}
        dirty={dirty}
      />

      <section className={`${panelClasses} p-5`}>
        <h2 className="text-base font-semibold">Sections</h2>
        <p className="mt-1 text-sm text-gray-600">Turn sections on or off, change their order, and fill them in. Empty sections stay hidden.</p>
        <ul className="mt-3 divide-y divide-gray-100">
          {sections.map((s, i) => {
            const addon = ADDON_SECTIONS[s.type];
            const locked = addon && !data.owned.includes(addon);
            const editable = !["schedule", "gallery", "rsvp", "registry", "photos"].includes(s.type);
            return (
              <li key={s.type} className="py-2">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex flex-1 items-center gap-2">
                    <input type="checkbox" checked={s.enabled} disabled={!!locked} onChange={(e) => setSection(i, { ...s, enabled: e.target.checked } as Section)} />
                    <span className={clsx(locked && "text-gray-500")}>{SECTION_LABELS[s.type]}</span>
                    {locked && <a href={`/client/dashboard/add-ons/${addon}`} className="text-xs text-cyan-700 underline">Needs {ADDON_NAMES[addon!]}</a>}
                    {s.type === "schedule" && <span className="text-xs text-gray-500">From your events on Guest List ({data.events.length})</span>}
                    {s.type === "gallery" && <span className="text-xs text-gray-500">Uses your photos below</span>}
                  </label>
                  <button type="button" aria-label={`Move ${SECTION_LABELS[s.type]} up`} className="inline-flex size-10 flex-none items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" aria-label={`Move ${SECTION_LABELS[s.type]} down`} className="inline-flex size-10 flex-none items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30" disabled={i === sections.length - 1} onClick={() => move(i, 1)}>↓</button>
                  {editable && (
                    <button type="button" className="text-cyan-700 underline" onClick={() => setOpen(open === s.type ? null : s.type)}>
                      {open === s.type ? "Done" : "Edit"}
                    </button>
                  )}
                </div>
                {open === s.type && editable && (
                  <div className="mt-3">
                    <SectionFields section={s} onChange={(next) => setSection(i, next)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="sticky bottom-4 z-10 flex items-center gap-3">
        <Button
          type="button"
          color="cyan"
          disabled={save.pending || !dirty}
          onClick={() =>
            save.run(
              () => saveSiteAction({ slug, title, templateId: templateId ?? undefined, palette, indexable, sections, freshStart }),
              () => {
                setDirty(false);
                setFreshStart(false);
              },
              "Saved."
            )
          }
        >
          {save.pending ? "Saving…" : site.exists ? "Save changes" : "Create my site"}
        </Button>
        {save.error && <p role="alert" className="text-sm text-red-600">{save.error}</p>}
        {!save.error && save.notice && !dirty && <p role="status" className="text-sm text-emerald-700">{save.notice}</p>}
      </div>

      {site.exists ? (
        <>
          <SitePhotos projectId={data.projectId} photos={site.photos} />
          <section className={`${panelClasses} space-y-3 p-5`}>
            <h2 className="text-base font-semibold">Password</h2>
            <p className="text-sm text-gray-600">
              {site.hasPassword ? "Guests need a password to see your site." : "Anyone with the link can see your site."}
            </p>
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                pw.run(() => setSitePasswordAction({ password }), () => setPassword(""), "Password saved.");
              }}
            >
              <input type="text" aria-label="New password" autoComplete="off" className={`${fieldClasses} max-w-xs`} placeholder={site.hasPassword ? "New password" : "Choose a password"} value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button type="submit" variant="outline" color="gray" disabled={pw.pending || password.trim().length < 4}>
                {site.hasPassword ? "Change" : "Add password"}
              </Button>
              {site.hasPassword && (
                <button type="button" className="text-sm text-red-600 underline" disabled={pw.pending} onClick={() => pw.run(() => setSitePasswordAction({ password: null }), undefined, "Password removed.")}>
                  Remove password
                </button>
              )}
            </form>
            {(pw.error || pw.notice) && <p role={pw.error ? "alert" : "status"} className={clsx("text-sm", pw.error ? "text-red-600" : "text-emerald-700")}>{pw.error || pw.notice}</p>}
          </section>
        </>
      ) : (
        <p className="text-sm text-gray-500">Create your site to add photos and a password.</p>
      )}
      {confirmDialog}
    </div>
  );
}

/** The website designs a couple can choose, and the chosen design's color sets. */
function TemplatePicker({
  templates,
  templateId,
  palette,
  onTemplate,
  onPalette,
}: {
  templates: TemplateChoice[];
  templateId: string | null;
  palette: string | null;
  onTemplate: (t: TemplateChoice) => void;
  onPalette: (key: string) => void;
}) {
  const chosen = templates.find((t) => t.id === templateId) ?? null;
  const shownPalette = chosen ? (chosen.palettes.some((p) => p.key === palette) ? palette : chosen.defaultPalette) : null;
  if (!templates.length) return null;
  return (
    <fieldset>
      <legend className="text-sm">Design</legend>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {templates.map((t) => {
          const p = t.palettes.find((x) => x.key === (t.id === templateId ? shownPalette : t.defaultPalette)) ?? t.palettes[0];
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === templateId}
              onClick={() => onTemplate(t)}
              className={clsx(
                "overflow-hidden rounded-xl border text-left text-xs transition-colors",
                t.id === templateId ? "border-cyan-600 ring-2 ring-cyan-200" : "border-gray-200 hover:border-gray-300"
              )}
            >
              {t.previewPath ? (
                // eslint-disable-next-line @next/next/no-img-element -- small preview of a published design
                <img src={mediaUrl("sites", t.previewPath)} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
              ) : (
                <span className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1" style={{ background: p?.bg, color: p?.ink }}>
                  <span className="text-lg" style={{ color: p?.accent, fontFamily: "Georgia, serif" }}>
                    A &amp; B
                  </span>
                  <span className="h-1.5 w-10 rounded-full" style={{ background: p?.soft }} />
                </span>
              )}
              <span className="block p-2">
                <span className="block text-sm font-medium text-gray-900">{t.name}</span>
                {t.tags.length > 0 && <span className="block truncate text-gray-500">{t.tags.join(" · ")}</span>}
                {t.archived && <span className="block text-amber-700">No longer offered to new sites</span>}
              </span>
            </button>
          );
        })}
      </div>
      {chosen?.description && <p className="mt-2 text-xs text-gray-600">{chosen.description}</p>}
      {chosen && chosen.palettes.length > 1 && (
        <div className="mt-3">
          <p className="text-sm">Colors</p>
          <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label="Colors">
            {chosen.palettes.map((p) => (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={shownPalette === p.key}
                onClick={() => onPalette(p.key)}
                className={clsx(
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs",
                  shownPalette === p.key ? "border-cyan-600 ring-2 ring-cyan-200" : "border-gray-200"
                )}
              >
                <span className="flex" aria-hidden="true">
                  {[p.bg, p.accent, p.soft].map((c, i) => (
                    <span key={i} className="-ml-1 h-4 w-4 rounded-full ring-1 ring-black/10 first:ml-0" style={{ background: c }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}

/** After a design with traditions is chosen: which tradition(s) to add, and adding them. */
function TraditionsPanel({
  template,
  savedTemplateId,
  packs,
  applied,
  dirty,
}: {
  template: TemplateChoice | null;
  savedTemplateId: string | null;
  packs: { key: string; name: string; description: string }[];
  applied: string[];
  dirty: boolean;
}) {
  const add = useAction();
  const offered = template ? offeredPacks(template.traditions, packs.map((p) => p.key)) : [];
  const mode = template?.traditions.mode ?? "none";
  const appliedHere = applied.filter((k) => offered.includes(k));
  const [picked, setPicked] = useState<string[]>(
    appliedHere.length ? appliedHere : mode === "preselected" ? offered : mode === "pick_one" && offered.length === 1 ? offered : []
  );
  if (!template || !offered.length) return null;

  const saved = savedTemplateId === template.id && !dirty;
  const name = (k: string) => packs.find((p) => p.key === k)?.name ?? k;
  const toggle = (k: string, on: boolean) => setPicked(mode === "pick_one" ? [k] : on ? [...picked, k] : picked.filter((x) => x !== k));
  const lockedPick = mode === "pick_one" && appliedHere.length > 0;

  return (
    <section className={`${panelClasses} space-y-3 p-5`} aria-labelledby="traditions-title">
      <h2 id="traditions-title" className="text-base font-semibold">
        Traditions
      </h2>
      <p className="text-sm text-gray-600">
        {mode === "pick_one"
          ? `${template.name} comes with tradition content. Which tradition is your wedding?`
          : mode === "preselected"
            ? `${template.name} comes with these traditions.`
            : "Add the traditions you're celebrating. You can mix them."}{" "}
        We&apos;ll add their events to your schedule, explain the customs for your guests in &ldquo;Our traditions&rdquo;,
        and add helpful FAQs. You can edit or remove anything afterwards.
      </p>
      <fieldset>
        <legend className="sr-only">Traditions</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {offered.map((k) => {
            const p = packs.find((x) => x.key === k);
            const isOn = picked.includes(k);
            return (
              <label
                key={k}
                className={clsx(
                  "flex cursor-pointer gap-3 rounded-xl border p-3 text-sm",
                  isOn ? "border-cyan-600 bg-cyan-50 ring-1 ring-cyan-600" : "border-gray-200",
                  lockedPick && !isOn && "cursor-not-allowed opacity-50"
                )}
              >
                <input
                  type={mode === "pick_one" ? "radio" : "checkbox"}
                  name="tradition"
                  className="mt-1"
                  checked={isOn}
                  disabled={lockedPick && !isOn}
                  onChange={(e) => toggle(k, e.target.checked)}
                />
                <span>
                  <span className="block font-medium text-gray-900">
                    {name(k)}
                    {applied.includes(k) && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Added</span>}
                  </span>
                  {p?.description && <span className="mt-0.5 block text-xs text-gray-600">{p.description}</span>}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={add.pending || !saved || picked.length === 0}
          title={!saved ? "Save your changes first" : undefined}
          onClick={() =>
            add.run(
              () => applyTraditionsAction(picked),
              undefined,
              "Added. Check your schedule, Our traditions and FAQ below."
            )
          }
        >
          {add.pending ? "Adding…" : picked.every((k) => applied.includes(k)) && picked.length ? "Add anything missing" : "Add to my site"}
        </Button>
        {!saved && <span className="text-sm text-amber-700">Save your design choice first, then add traditions.</span>}
        {add.notice && <span role="status" className="text-sm text-emerald-700">{add.notice}</span>}
        {add.error && <span role="alert" className="text-sm text-red-600">{add.error}</span>}
      </div>
      <p className="text-xs text-gray-500">
        Family-only events like Mehndi are added as &ldquo;invited guests only&rdquo;: they don&apos;t show on your public schedule.
        Choose who&apos;s invited on the Guest List.
      </p>
    </section>
  );
}
