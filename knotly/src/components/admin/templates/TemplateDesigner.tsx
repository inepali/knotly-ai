// src/components/admin/templates/TemplateDesigner.tsx — Admin → Templates designer
// (wedding-site-templates-admin-spec.md, step 3). Tabs on the left edit the draft; the preview on
// the right (an iframe, so phone and desktop widths behave like the real site) updates as you go.
// Saving changes the draft only; couples see a template once it's published.
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  deleteTemplateAction,
  loadPreviewSiteAction,
  publishChecksAction,
  publishTemplateAction,
  requestTemplateUploadAction,
  restoreVersionAction,
  saveTemplateDraftAction,
  setTemplateArchivedAction,
} from "@/app/admin/templates/actions";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import SectionFields from "@/components/website/SectionFields";
import { buttonClasses, chipClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { encodeImage } from "@/lib/image-encode";
import type { PublicSite } from "@/lib/public-site";
import { PATTERN_NAMES, patternImage } from "@/lib/site-patterns";
import {
  DIVIDERS,
  FONTS,
  HERO_STYLES,
  PATTERNS,
  PHOTO_FRAMES,
  RADII,
  SECTION_STYLES,
  paletteContrast,
  resolveLook,
  type FontKey,
  type Palette,
  type TemplateDesign,
  type TemplateTraditions,
} from "@/lib/site-templates";
import { uploadWithTicket } from "@/lib/storage/client";
import { mediaUrl } from "@/lib/storage/areas";
import { SECTION_LABELS, type Section } from "@/lib/wedding-site";
import { PREVIEW_MSG, type PreviewMessage } from "@/lib/template-preview";
import type { PublishCheck, VersionRow } from "@/lib/site-template-admin";

export type DesignerDraft = {
  id: string;
  key: string;
  name: string;
  description: string;
  tags: string[];
  sort: number;
  previewPath: string | null;
  design: TemplateDesign;
  starterSections: Section[];
  traditions: TemplateTraditions;
};

type PackChoice = { key: string; name: string; status: string; live: boolean };

type Layout = TemplateDesign["layout"];

const TABS = ["Basics", "Colors", "Type", "Layout", "Pattern & motif", "Starter sections", "Traditions", "Versions"] as const;
type Tab = (typeof TABS)[number];

const HEX = /^#[0-9a-fA-F]{6}$/;

const OPTION_TEXT: {
  hero: Record<Layout["hero"], [string, string]>;
  sections: Record<Layout["sections"], [string, string]>;
  divider: Record<Layout["divider"], [string, string]>;
  radius: Record<Layout["radius"], [string, string]>;
  photoFrame: Record<Layout["photoFrame"], [string, string]>;
} = {
  hero: {
    photo_full: ["Photo, then names", "Big cover photo with the names under it (the original layout)."],
    photo_overlay: ["Names over photo", "Full-height cover photo with the names on top."],
    photo_split: ["Side by side", "Photo on one side, names on the other."],
    framed: ["Framed photo", "Cover photo inside a double border."],
    text_only: ["Names only", "No cover photo, just the names."],
  },
  sections: {
    plain: ["Plain", "Sections sit on the background."],
    cards: ["Cards", "Each section on a soft card."],
    bordered: ["Bordered", "A thin accent outline around each section."],
  },
  divider: {
    none: ["None", "No break between sections."],
    line: ["Line", "A short accent line."],
    motif: ["Ornament", "The motif image (or a small diamond)."],
    pattern_band: ["Pattern band", "A thin strip of the pattern."],
  },
  radius: {
    none: ["Square", "Sharp corners."],
    soft: ["Soft", "Gently rounded (the original)."],
    round: ["Round", "Very rounded."],
  },
  photoFrame: {
    none: ["None", "Rounded like the corners."],
    arch: ["Arch", "Arched top."],
    circle: ["Circle", "Round crop."],
    border: ["Border", "A thin accent border."],
  },
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "Rani Pink & Gold" → "rani_pink_gold", unique among the palettes. */
function paletteKey(name: string, taken: string[]) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30) || "palette";
  let k = base;
  for (let n = 2; taken.includes(k); n++) k = `${base}_${n}`;
  return k;
}

// ---------- small controls ----------

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  // While typing, the box shows what's typed; otherwise it shows the saved color.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <label className="block text-xs text-gray-700">
      {label}
      <span className="mt-1 flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} color`}
          value={HEX.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
        />
        <input
          className="min-h-9 w-24 rounded-lg border border-gray-300 px-2 font-mono text-sm"
          value={typing ?? value}
          maxLength={7}
          aria-label={`${label} hex`}
          onChange={(e) => {
            setTyping(e.target.value);
            if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          onBlur={() => setTyping(null)}
        />
      </span>
    </label>
  );
}

function OptionCards<K extends string>({
  name,
  options,
  text,
  value,
  onChange,
}: {
  name: string;
  options: readonly K[];
  text: Record<K, [string, string]>;
  value: K;
  onChange: (v: K) => void;
}) {
  return (
    <fieldset>
      <legend className={labelClasses}>{name}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={`rounded-xl border p-3 text-left text-sm transition-colors ${
              value === o ? "border-cyan-700 bg-cyan-50 ring-1 ring-cyan-700" : "border-gray-200 bg-white hover:border-gray-300"
            }`}
          >
            <span className="block font-medium text-gray-900">{text[o][0]}</span>
            <span className="mt-0.5 block text-xs text-gray-600">{text[o][1]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ImagePicker({
  label,
  hint,
  path,
  edge,
  templateId,
  onChange,
}: {
  label: string;
  hint: string;
  path: string | null | undefined;
  edge: number;
  templateId: string;
  onChange: (path: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function pick(file: File) {
    setError("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10_000_000) {
      setError("Use a JPG, PNG or WebP under 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const img = await encodeImage(file, edge, 0.9);
      const t = await requestTemplateUploadAction({ templateId, contentType: img.blob.type, bytes: img.blob.size });
      if (!t.ok) throw new Error(t.error);
      const up = await uploadWithTicket(t.data.ticket, img.blob);
      if (up) throw new Error(up);
      onChange(t.data.path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that image.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <p className={labelClasses}>{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        {path ? (
          // eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded template image
          <img src={mediaUrl("sites", path)} alt="" className="h-16 max-w-40 rounded object-contain ring-1 ring-gray-200" />
        ) : (
          <span className="flex h-16 w-24 items-center justify-center rounded bg-gray-50 text-xs text-gray-500 ring-1 ring-gray-200">None</span>
        )}
        <label className={buttonClasses("outline", "sm")}>
          {busy ? "Uploading…" : path ? "Replace" : "Upload"}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])}
          />
        </label>
        {path && (
          <button type="button" className={buttonClasses("ghost", "sm")} onClick={() => onChange(null)}>
            Remove
          </button>
        )}
      </div>
      <p className={hintClasses}>{hint}</p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

// ---------- tabs ----------

function BasicsTab({
  d,
  set,
  keyLocked,
  tagsText,
  setTagsText,
}: {
  d: DesignerDraft;
  set: (p: Partial<DesignerDraft>) => void;
  keyLocked: boolean;
  tagsText: string;
  setTagsText: (s: string) => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="t-name" className={labelClasses}>
          Name
        </label>
        <input id="t-name" className={fieldClasses} value={d.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
        <p className={hintClasses}>What couples see in the template picker. You can rename it any time.</p>
      </div>
      <div>
        <label htmlFor="t-key" className={labelClasses}>
          Key
        </label>
        <input
          id="t-key"
          className={`${fieldClasses} font-mono`}
          value={d.key}
          maxLength={40}
          disabled={keyLocked}
          onChange={(e) => set({ key: e.target.value })}
        />
        <p className={hintClasses}>{keyLocked ? "Locked: this template has been published." : "Lowercase letters, numbers and underscores. Locked after the first publish."}</p>
      </div>
      <div>
        <label htmlFor="t-desc" className={labelClasses}>
          Short description
        </label>
        <textarea id="t-desc" rows={2} className={fieldClasses} value={d.description} maxLength={200} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor="t-tags" className={labelClasses}>
            Tags
          </label>
          <input id="t-tags" className={fieldClasses} value={tagsText} placeholder="South Asian, Hindu, Sikh" onChange={(e) => setTagsText(e.target.value)} />
          <p className={hintClasses}>Separate with commas. Up to 8.</p>
        </div>
        <div>
          <label htmlFor="t-sort" className={labelClasses}>
            Order
          </label>
          <input
            id="t-sort"
            type="number"
            min={0}
            max={10000}
            className={fieldClasses}
            value={d.sort}
            onChange={(e) => set({ sort: Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0))) })}
          />
          <p className={hintClasses}>Lower shows first.</p>
        </div>
      </div>
      <ImagePicker
        label="Preview image"
        hint="Shown in the template picker. A screenshot of the preview works well (1200 px wide)."
        path={d.previewPath}
        edge={1200}
        templateId={d.id}
        onChange={(previewPath) => set({ previewPath })}
      />
    </div>
  );
}

function ColorsTab({ design, setDesign, usedBy }: { design: TemplateDesign; setDesign: (d: TemplateDesign) => void; usedBy: number }) {
  const setPalette = (i: number, p: Partial<Palette>) =>
    setDesign({ ...design, palettes: design.palettes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const add = () => {
    const base = design.palettes[design.palettes.length - 1];
    const name = `Palette ${design.palettes.length + 1}`;
    setDesign({ ...design, palettes: [...design.palettes, { ...base, name, key: paletteKey(name, design.palettes.map((p) => p.key)) }] });
  };
  const remove = (i: number) => {
    const palettes = design.palettes.filter((_, j) => j !== i);
    const removed = design.palettes[i].key;
    setDesign({ ...design, palettes, defaultPalette: design.defaultPalette === removed ? palettes[0].key : design.defaultPalette });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Couples pick one of these color sets. Each needs readable text: the badges check contrast as you go.
        {usedBy > 0 && " Sites already on this template keep their color set, so don't remove one they might use."}
      </p>
      {design.palettes.map((p, i) => {
        const checks = paletteContrast(p);
        return (
          <div key={p.key} className="rounded-xl border border-gray-200 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-1 text-sm">
                <span className={labelClasses}>Name</span>
                <input className={fieldClasses} value={p.name} maxLength={40} onChange={(e) => setPalette(i, { name: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 pb-2 text-sm text-gray-800">
                <input
                  type="radio"
                  name="default-palette"
                  checked={design.defaultPalette === p.key}
                  onChange={() => setDesign({ ...design, defaultPalette: p.key })}
                />
                Default
              </label>
              {design.palettes.length > 1 && (
                <button type="button" className={buttonClasses("ghost", "sm")} onClick={() => remove(i)}>
                  Remove
                </button>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <ColorField label="Background" value={p.bg} onChange={(bg) => setPalette(i, { bg })} />
              <ColorField label="Text" value={p.ink} onChange={(ink) => setPalette(i, { ink })} />
              <ColorField label="Accent" value={p.accent} onChange={(accent) => setPalette(i, { accent })} />
              <ColorField label="Soft (cards)" value={p.soft} onChange={(soft) => setPalette(i, { soft })} />
              <ColorField label="Second accent" value={p.accent2 ?? p.accent} onChange={(accent2) => setPalette(i, { accent2 })} />
            </div>
            <ul className="mt-3 flex flex-wrap gap-2 text-xs">
              {checks.map((c) => (
                <li
                  key={c.pair}
                  className={`rounded-full px-2.5 py-1 font-medium ${c.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}
                >
                  {c.ok ? "✓" : "✕"} {c.pair} {c.ratio}:1 <span className="font-normal">(needs {c.min})</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center gap-3 rounded-lg p-3 text-sm" style={{ background: p.bg, color: p.ink }}>
              <span style={{ color: p.accent }} className="font-semibold">
                Accent heading
              </span>
              <span>Body text</span>
              <span className="rounded px-2 py-0.5" style={{ background: p.soft }}>
                Card
              </span>
              <span className="ml-auto rounded-full px-3 py-1 font-semibold text-white" style={{ background: p.accent }}>
                RSVP
              </span>
            </div>
          </div>
        );
      })}
      {design.palettes.length < 4 && (
        <button type="button" className={buttonClasses("outline", "sm")} onClick={add}>
          Add a color set
        </button>
      )}
    </div>
  );
}

function TypeTab({ design, setDesign }: { design: TemplateDesign; setDesign: (d: TemplateDesign) => void }) {
  const f = design.fonts;
  const setFonts = (p: Partial<TemplateDesign["fonts"]>) => setDesign({ ...design, fonts: { ...f, ...p } });
  const fontKeys = Object.keys(FONTS) as FontKey[];
  return (
    <div className="space-y-5">
      {(["display", "body"] as const).map((slot) => (
        <div key={slot}>
          <label htmlFor={`font-${slot}`} className={labelClasses}>
            {slot === "display" ? "Headings font" : "Body font"}
          </label>
          <select id={`font-${slot}`} className={fieldClasses} value={f[slot]} onChange={(e) => setFonts({ [slot]: e.target.value as FontKey })}>
            {fontKeys.map((k) => (
              <option key={k} value={k}>
                {FONTS[k].name}
              </option>
            ))}
          </select>
          <p className="mt-2 truncate text-2xl text-gray-900" style={{ fontFamily: FONTS[f[slot]].stack }}>
            Asha &amp; Daniel · October 16, 2027
          </p>
        </div>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="font-weight" className={labelClasses}>
            Heading weight
          </label>
          <select
            id="font-weight"
            className={fieldClasses}
            value={f.headingWeight}
            onChange={(e) => setFonts({ headingWeight: Number(e.target.value) as 400 | 500 | 600 | 700 })}
          >
            <option value={400}>Regular</option>
            <option value={500}>Medium</option>
            <option value={600}>Semibold</option>
            <option value={700}>Bold</option>
          </select>
        </div>
        <div>
          <label htmlFor="font-case" className={labelClasses}>
            Heading letters
          </label>
          <select
            id="font-case"
            className={fieldClasses}
            value={f.headingCase}
            onChange={(e) => setFonts({ headingCase: e.target.value as TemplateDesign["fonts"]["headingCase"] })}
          >
            <option value="normal">As typed</option>
            <option value="upper">ALL CAPS</option>
            <option value="small-caps">Small caps</option>
          </select>
        </div>
      </div>
      <p className={hintClasses}>Need another font? Fonts are added in code (ask the dev team), so pages only load fonts that are set up.</p>
    </div>
  );
}

function LayoutTab({ design, setDesign }: { design: TemplateDesign; setDesign: (d: TemplateDesign) => void }) {
  const set = (p: Partial<Layout>) => setDesign({ ...design, layout: { ...design.layout, ...p } });
  const l = design.layout;
  return (
    <div className="space-y-6">
      <OptionCards name="Top of the page" options={HERO_STYLES} text={OPTION_TEXT.hero} value={l.hero} onChange={(hero) => set({ hero })} />
      <OptionCards name="Sections" options={SECTION_STYLES} text={OPTION_TEXT.sections} value={l.sections} onChange={(sections) => set({ sections })} />
      <OptionCards name="Between sections" options={DIVIDERS} text={OPTION_TEXT.divider} value={l.divider} onChange={(divider) => set({ divider })} />
      <OptionCards name="Corners" options={RADII} text={OPTION_TEXT.radius} value={l.radius} onChange={(radius) => set({ radius })} />
      <OptionCards name="Photo frame" options={PHOTO_FRAMES} text={OPTION_TEXT.photoFrame} value={l.photoFrame} onChange={(photoFrame) => set({ photoFrame })} />
    </div>
  );
}

function PatternTab({ d, setDesign }: { d: DesignerDraft; setDesign: (d: TemplateDesign) => void }) {
  const design = d.design;
  const p = design.pattern;
  const palette = design.palettes.find((x) => x.key === design.defaultPalette) ?? design.palettes[0];
  const opacity = p.opacity;
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className={labelClasses}>Background pattern</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <button
            type="button"
            aria-pressed={p.kind === "none"}
            onClick={() => setDesign({ ...design, pattern: { kind: "none", opacity } })}
            className={`flex h-20 items-end rounded-xl border p-2 text-left text-xs ${p.kind === "none" ? "border-cyan-700 ring-1 ring-cyan-700" : "border-gray-200"}`}
            style={{ background: palette.bg, color: palette.ink }}
          >
            None
          </button>
          {PATTERNS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={p.kind === "builtin" && p.key === k}
              onClick={() => setDesign({ ...design, pattern: { kind: "builtin", key: k, opacity } })}
              className={`flex h-20 items-end rounded-xl border p-2 text-left text-xs ${
                p.kind === "builtin" && p.key === k ? "border-cyan-700 ring-1 ring-cyan-700" : "border-gray-200"
              }`}
              style={{ background: palette.bg, color: palette.ink, backgroundImage: patternImage(k, palette.accent, 0.15) ?? undefined }}
            >
              <span className="rounded px-1" style={{ background: palette.bg }}>
                {PATTERN_NAMES[k]}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <ImagePicker
        label="Or a texture image"
        hint="Repeats behind the page, shown faintly. A seamless 800 px tile works best."
        path={p.kind === "image" ? p.path : null}
        edge={800}
        templateId={d.id}
        onChange={(path) => setDesign({ ...design, pattern: path ? { kind: "image", path, opacity } : { kind: "none", opacity } })}
      />

      <div>
        <label htmlFor="pat-opacity" className={labelClasses}>
          Strength: {Math.round(opacity * 100)}%
        </label>
        <input
          id="pat-opacity"
          type="range"
          min={3}
          max={15}
          step={1}
          value={Math.round(opacity * 100)}
          disabled={p.kind === "none"}
          onChange={(e) => setDesign({ ...design, pattern: { ...p, opacity: Number(e.target.value) / 100 } })}
          className="w-full max-w-xs accent-cyan-700"
        />
        <p className={hintClasses}>Keep it subtle: 4–8% is usually right.</p>
      </div>

      <ImagePicker
        label="Motif (ornament)"
        hint="A small mark above section titles, and the 'Ornament' divider. Use a PNG or WebP with a transparent background, about 256 px."
        path={design.motif.path ?? null}
        edge={256}
        templateId={d.id}
        onChange={(path) => setDesign({ ...design, motif: path ? { path } : {} })}
      />
    </div>
  );
}

function SectionsTab({ sections, onChange }: { sections: Section[]; onChange: (s: Section[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const setSection = (i: number, s: Section) => onChange(sections.map((x, j) => (j === i ? s : x)));
  const move = (i: number, by: number) => {
    const next = [...sections];
    const [s] = next.splice(i, 1);
    next.splice(i + by, 0, s);
    onChange(next);
  };
  return (
    <div>
      <p className="text-sm text-gray-600">
        What a new site on this template starts with: which sections are on, their order, and starter text. Couples can change
        all of it, and changing this never touches sites that already exist.
      </p>
      <ul className="mt-3 divide-y divide-gray-100">
        {sections.map((s, i) => {
          const editable = !["schedule", "gallery", "rsvp", "registry", "photos"].includes(s.type);
          return (
            <li key={s.type} className="py-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex flex-1 items-center gap-2">
                  <input type="checkbox" checked={s.enabled} onChange={(e) => setSection(i, { ...s, enabled: e.target.checked } as Section)} />
                  {SECTION_LABELS[s.type]}
                </label>
                <button
                  type="button"
                  aria-label={`Move ${SECTION_LABELS[s.type]} up`}
                  className="inline-flex size-9 items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${SECTION_LABELS[s.type]} down`}
                  className="inline-flex size-9 items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30"
                  disabled={i === sections.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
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
    </div>
  );
}

const MODES: Record<TemplateTraditions["mode"], [string, string]> = {
  none: ["No traditions", "This template doesn't offer any tradition packs."],
  pick_one: ["Couple picks one", "The couple chooses one of the packs below (e.g. Hindu, Sikh or Gujarati)."],
  preselected: ["Added for them", "The packs below are added for the couple; they can remove anything."],
  any: ["Couple picks any", "The couple can add any of the packs below. Leave all unticked to offer every live pack."],
};

function TraditionsTab({ value, packs, onChange }: { value: TemplateTraditions; packs: PackChoice[]; onChange: (t: TemplateTraditions) => void }) {
  const toggle = (k: string, on: boolean) => onChange({ ...value, packs: on ? [...value.packs, k] : value.packs.filter((x) => x !== k) });
  const missing = value.packs.filter((k) => !packs.some((p) => p.key === k));
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className={labelClasses}>How couples get traditions</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(MODES) as TemplateTraditions["mode"][]).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={value.mode === m}
              onClick={() => onChange({ mode: m, packs: m === "none" ? [] : value.packs })}
              className={`rounded-xl border p-3 text-left text-sm ${
                value.mode === m ? "border-cyan-700 bg-cyan-50 ring-1 ring-cyan-700" : "border-gray-200 bg-white hover:border-gray-300"
              }`}
            >
              <span className="block font-medium text-gray-900">{MODES[m][0]}</span>
              <span className="mt-0.5 block text-xs text-gray-600">{MODES[m][1]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {value.mode !== "none" && (
        <fieldset>
          <legend className={labelClasses}>Packs</legend>
          {packs.length === 0 ? (
            <p className="text-sm text-gray-600">
              No packs yet. Create them in{" "}
              <Link href="/admin/traditions" className="text-cyan-700 underline">
                Tradition packs
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-1">
              {packs.map((p) => (
                <li key={p.key}>
                  <label className="flex items-center gap-2 text-sm text-gray-800">
                    <input type="checkbox" checked={value.packs.includes(p.key)} onChange={(e) => toggle(p.key, e.target.checked)} />
                    {p.name}
                    {!p.live && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Not reviewed yet</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {missing.length > 0 && (
            <p className="mt-2 text-xs text-red-700">
              Archived or missing: {missing.join(", ")}.{" "}
              <button type="button" className="underline" onClick={() => onChange({ ...value, packs: value.packs.filter((k) => !missing.includes(k)) })}>
                Remove {missing.length === 1 ? "it" : "them"}
              </button>
            </p>
          )}
          <p className={hintClasses}>The template can only be published once every pack it offers has been reviewed.</p>
        </fieldset>
      )}
    </div>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function VersionsTab({
  versions,
  disabled,
  onRestore,
}: {
  versions: VersionRow[];
  disabled: boolean;
  onRestore: (v: VersionRow) => void;
}) {
  if (!versions.length) return <p className="text-sm text-gray-600">Not published yet. Each publish is kept here so you can go back to it.</p>;
  return (
    <div>
      <p className="text-sm text-gray-600">
        Every publish is kept. Restoring copies that version into the draft; publish it again to put it live.
      </p>
      <ol className="mt-3 divide-y divide-gray-100">
        {versions.map((v) => (
          <li key={v.version} className="flex flex-wrap items-start gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900">
                Version {v.version}
                {v.live && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Live</span>}
              </p>
              <p className="text-xs text-gray-600">
                {when(v.publishedAt)}
                {v.publishedBy && <> · {v.publishedBy}</>}
              </p>
              <p className="mt-1 text-xs text-gray-700">{v.changes.length ? v.changes.join(", ") + (v.changes[0] === "First version" ? "" : " changed") : "No changes"}</p>
            </div>
            {!v.live && (
              <button type="button" className={buttonClasses("outline", "sm")} disabled={disabled} onClick={() => onRestore(v)}>
                Restore
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

type PublishState = { checks: PublishCheck[] | null; usedBy: number; error: string };

function PublishDialog({
  open,
  name,
  state,
  pending,
  onClose,
  onPublish,
}: {
  open: boolean;
  name: string;
  state: PublishState;
  pending: boolean;
  onClose: () => void;
  onPublish: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const { checks, usedBy, error } = state;
  const ready = !!checks && checks.every((c) => c.ok);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="publish-title" className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <div className="space-y-4 px-6 pt-6 pb-2">
        <h2 id="publish-title" className="text-lg font-semibold text-gray-900">
          Publish {name}
        </h2>
        {!checks && !error && <p className="text-sm text-gray-600">Saving and checking the template…</p>}
        {checks && (
          <ul className="space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex gap-2">
                <span aria-hidden="true" className={c.ok ? "text-emerald-700" : "text-red-700"}>
                  {c.ok ? "✓" : "✕"}
                </span>
                <span>
                  <span className={c.ok ? "text-gray-800" : "font-medium text-red-800"}>{c.label}</span>
                  <span className="sr-only">{c.ok ? " (passed)" : " (needs fixing)"}</span>
                  {c.detail && <span className="block text-xs text-gray-600">{c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {checks && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {usedBy > 0
              ? `Used by ${plural(usedBy, "site")}. Their look changes as soon as you publish. Their text and photos don't change.`
              : "No sites use this template yet. Couples will be able to choose it once it's published."}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
        <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" disabled={pending || !ready} className={buttonClasses("success", "md")} onClick={onPublish}>
          {pending && checks ? "Publishing…" : "Publish"}
        </button>
      </div>
    </dialog>
  );
}

// ---------- the designer ----------

export default function TemplateDesigner({
  initial,
  status,
  keyLocked,
  usedBy,
  designWasInvalid,
  sites,
  publishedVersion,
  unpublishedChanges,
  versions,
  packs,
}: {
  initial: DesignerDraft;
  status: "draft" | "published" | "archived";
  keyLocked: boolean;
  usedBy: number;
  designWasInvalid: boolean;
  sites: string[];
  publishedVersion: number | null;
  /** What the saved draft changes compared with the live version (published templates only). */
  unpublishedChanges: string[];
  versions: VersionRow[];
  packs: PackChoice[];
}) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [publishing, setPublishing] = useState(false);
  const [pub, setPub] = useState<PublishState>({ checks: null, usedBy: 0, error: "" });
  const [savedSinceLoad, setSavedSinceLoad] = useState(false);
  const archived = status === "archived";
  const [d, setD] = useState<DesignerDraft>(initial);
  const [tagsText, setTagsTextRaw] = useState(initial.tags.join(", "));
  const [tab, setTab] = useState<Tab>("Basics");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    designWasInvalid ? { ok: false, text: "The saved design couldn't be read, so this shows a blank design. Saving replaces it." } : null
  );
  const [pending, start] = useTransition();

  // Preview controls.
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [previewPalette, setPreviewPalette] = useState(initial.design.defaultPalette);
  const [content, setContent] = useState("sample");
  const [realSite, setRealSite] = useState<PublicSite | null>(null);
  const [contentError, setContentError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);

  const set = useCallback((p: Partial<DesignerDraft>) => {
    setD((x) => ({ ...x, ...p }));
    setDirty(true);
  }, []);
  const setDesign = useCallback((design: TemplateDesign) => set({ design }), [set]);
  const setTagsText = (t: string) => {
    setTagsTextRaw(t);
    setDirty(true);
  };
  const tags = useMemo(
    () => [...new Set(tagsText.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 8),
    [tagsText]
  );

  // The preview palette follows the palettes list (a removed one falls back to the default).
  const paletteKeys = d.design.palettes.map((p) => p.key);
  const shownPalette = paletteKeys.includes(previewPalette) ? previewPalette : d.design.defaultPalette;
  const look = useMemo(() => resolveLook(d.design, shownPalette), [d.design, shownPalette]);

  const send = useCallback(() => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    const m: PreviewMessage = { type: PREVIEW_MSG, look, sections: d.starterSections, site: content === "sample" ? null : realSite };
    w.postMessage(m, window.location.origin);
  }, [look, d.starterSections, content, realSite]);

  useEffect(send, [send]);
  useEffect(() => {
    const onReady = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === `${PREVIEW_MSG}-ready`) send();
    };
    window.addEventListener("message", onReady);
    return () => window.removeEventListener("message", onReady);
  }, [send]);

  // Don't lose unsaved work by closing the tab.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const pickContent = (v: string) => {
    setContent(v);
    setContentError("");
    if (v === "sample") return setRealSite(null);
    start(async () => {
      const r = await loadPreviewSiteAction(v);
      if (!r.ok) {
        setContentError(r.error);
        setContent("sample");
        setRealSite(null);
      } else setRealSite(r.site);
    });
  };

  const saveDraft = useCallback(async (): Promise<boolean> => {
    const r = await saveTemplateDraftAction({
        id: d.id,
        name: d.name,
        key: d.key,
        description: d.description,
        tags,
        sort: d.sort,
        previewPath: d.previewPath,
        design: d.design,
      starterSections: d.starterSections,
      traditions: d.traditions,
    });
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return false;
    }
    setDirty(false);
    setSavedSinceLoad(true);
    return true;
  }, [d, tags]);

  const save = () => {
    setMsg(null);
    start(async () => {
      if (await saveDraft()) setMsg({ ok: true, text: status === "published" ? "Draft saved. Couples still see the published version." : "Draft saved." });
    });
  };
  // Publish: save unsaved work, run the checks, and show them; publishing waits for the admin.
  const openPublish = () => {
    setMsg(null);
    setPub({ checks: null, usedBy: 0, error: "" });
    setPublishing(true);
    start(async () => {
      if (dirty && !(await saveDraft())) return setPub({ checks: null, usedBy: 0, error: "Couldn't save your changes, so nothing was published." });
      const r = await publishChecksAction(d.id);
      if (!r.ok) return setPub({ checks: null, usedBy: 0, error: r.error });
      setPub({ checks: r.checks, usedBy: r.usedBy, error: "" });
    });
  };
  const publish = () =>
    start(async () => {
      const r = await publishTemplateAction(d.id);
      if (!r.ok) return setPub((x) => ({ ...x, error: r.error }));
      setPublishing(false);
      setMsg({ ok: true, text: `Published version ${r.version}.` });
      router.refresh();
    });

  const act = (run: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      setMsg(null);
      const r = await run();
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: done });
      router.refresh();
    });

  const restore = async (v: VersionRow) => {
    const yes = await confirm({
      title: `Restore version ${v.version}?`,
      message: dirty
        ? "This replaces the draft, including your unsaved changes, with that version. Couples see nothing until you publish."
        : "This replaces the draft with that version. Couples see nothing until you publish.",
      confirmLabel: "Restore to draft",
    });
    if (yes) act(() => restoreVersionAction(d.id, v.version), `Version ${v.version} restored to the draft.`);
  };
  const discard = async () => {
    if (!publishedVersion) return;
    const yes = await confirm({
      title: "Discard draft changes?",
      message: "The draft goes back to the live version. Your unpublished changes are lost.",
      confirmLabel: "Discard changes",
      tone: "danger",
    });
    if (yes) act(() => restoreVersionAction(d.id, publishedVersion), "Draft changes discarded.");
  };
  const archive = async (on: boolean) => {
    const yes = await confirm(
      on
        ? {
            title: `Archive ${d.name}?`,
            message: `New couples won't see it. ${usedBy ? `The ${plural(usedBy, "site")} using it keep their look.` : ""}`,
            confirmLabel: "Archive",
          }
        : { title: `Restore ${d.name} from the archive?`, message: "Couples can choose it again.", confirmLabel: "Restore" }
    );
    if (yes) act(() => setTemplateArchivedAction(d.id, on), on ? "Archived." : "Restored from the archive.");
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Delete ${d.name}?`,
      message: "It was never published, so no site uses it. This can't be undone.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!yes) return;
    start(async () => {
      const r = await deleteTemplateAction(d.id);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setDirty(false);
      router.push("/admin/templates");
    });
  };

  const failing = d.design.palettes.filter((p) => paletteContrast(p).some((c) => !c.ok)).map((p) => p.name);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/templates" className="text-sm text-cyan-700 hover:underline">
          ← Website templates
        </Link>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">{d.name || "Untitled template"}</h1>
        <span className="text-sm text-gray-600">
          {status === "draft" ? "Draft, not published yet" : archived ? "Archived" : `Published, version ${publishedVersion}`} · Used by{" "}
          {plural(usedBy, "site")}
        </span>
        <span className="ml-auto flex gap-2">
          {publishedVersion === null ? (
            <button type="button" className={buttonClasses("dangerOutline", "sm")} disabled={pending} onClick={remove}>
              Delete
            </button>
          ) : (
            <button type="button" className={buttonClasses("outline", "sm")} disabled={pending} onClick={() => archive(!archived)}>
              {archived ? "Restore from archive" : "Archive"}
            </button>
          )}
        </span>
      </div>
      {archived && (
        <p className="mt-3 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">
          Archived: new couples can&apos;t choose it, and sites already using it keep their last published look. Restore it to edit or publish.
        </p>
      )}
      {!archived && publishedVersion !== null && (unpublishedChanges.length > 0 || savedSinceLoad) && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          The draft has changes couples don&apos;t see yet
          {unpublishedChanges.length > 0 && !savedSinceLoad ? ` (${unpublishedChanges.join(", ")})` : ""}. Publish to put them live.
        </p>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        {/* Settings */}
        <div className={`${panelClasses} flex min-h-0 flex-col`}>
          <div role="tablist" aria-label="Template settings" className="flex flex-wrap gap-2 border-b border-gray-100 p-4">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={chipClasses(tab === t)} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={tab} className="p-5">
            {tab === "Basics" && <BasicsTab d={d} set={set} keyLocked={keyLocked} tagsText={tagsText} setTagsText={setTagsText} />}
            {tab === "Colors" && <ColorsTab design={d.design} setDesign={setDesign} usedBy={usedBy} />}
            {tab === "Type" && <TypeTab design={d.design} setDesign={setDesign} />}
            {tab === "Layout" && <LayoutTab design={d.design} setDesign={setDesign} />}
            {tab === "Pattern & motif" && <PatternTab d={d} setDesign={setDesign} />}
            {tab === "Starter sections" && <SectionsTab sections={d.starterSections} onChange={(starterSections) => set({ starterSections })} />}
            {tab === "Traditions" && <TraditionsTab value={d.traditions} packs={packs} onChange={(traditions) => set({ traditions })} />}
            {tab === "Versions" && <VersionsTab versions={versions} disabled={pending || archived} onRestore={restore} />}
          </div>
          <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-gray-100 bg-white px-5 py-4">
            <button type="button" className={buttonClasses("primary", "md")} disabled={pending || !dirty || archived} onClick={save}>
              {pending ? "Saving…" : "Save draft"}
            </button>
            <button type="button" className={buttonClasses("success", "md")} disabled={pending || archived} onClick={openPublish}>
              Publish…
            </button>
            {publishedVersion !== null && !archived && (unpublishedChanges.length > 0 || savedSinceLoad || dirty) && (
              <button type="button" className={buttonClasses("ghost", "md")} disabled={pending} onClick={discard}>
                Discard changes
              </button>
            )}
            {dirty && !msg && <span className="text-sm text-gray-600">Unsaved changes</span>}
            {msg && (
              <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>
                {msg.text}
              </span>
            )}
            {failing.length > 0 && (
              <span className="basis-full text-xs text-amber-800">
                Contrast too low in {failing.join(", ")}: fix it before publishing (Colors tab).
              </span>
            )}
          </div>
        </div>

        {/* Preview */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Preview size" className="flex gap-1">
              <button type="button" className={chipClasses(device === "desktop")} onClick={() => setDevice("desktop")}>
                Desktop
              </button>
              <button type="button" className={chipClasses(device === "phone")} onClick={() => setDevice("phone")}>
                Phone
              </button>
            </div>
            {d.design.palettes.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                Colors
                <select className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" value={shownPalette} onChange={(e) => setPreviewPalette(e.target.value)}>
                  {d.design.palettes.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-gray-700">
              Content
              <select className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" value={content} onChange={(e) => pickContent(e.target.value)}>
                <option value="sample">Sample wedding</option>
                {sites.map((s) => (
                  <option key={s} value={s}>
                    Real site: {s}
                  </option>
                ))}
              </select>
            </label>
            {contentError && (
              <span role="alert" className="text-sm text-red-700">
                {contentError}
              </span>
            )}
          </div>
          <div className="mt-3 flex justify-center rounded-2xl bg-gray-200/70 p-3">
            <iframe
              ref={frame}
              src="/template-preview"
              title="Template preview"
              className="h-[78vh] rounded-xl bg-white shadow-lg ring-1 ring-gray-900/10"
              style={{ width: device === "phone" ? 390 : "100%" }}
            />
          </div>
          <p className={hintClasses}>The preview shows your unsaved draft. Links in it don&apos;t open.</p>
        </div>
      </div>
      <PublishDialog open={publishing} name={d.name} state={pub} pending={pending} onClose={() => setPublishing(false)} onPublish={publish} />
      {confirmDialog}
    </div>
  );
}
