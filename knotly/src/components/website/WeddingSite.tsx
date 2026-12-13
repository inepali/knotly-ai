// src/components/website/WeddingSite.tsx — the public wedding website (server-rendered).
// Also used for the editor's preview link; everything shown comes from PublicSite only.
import Link from "next/link";
import { isPhotoWallArchived } from "@/lib/photo-share";
import type { PublicSite } from "@/lib/public-site";
import type { PublicRegistry } from "@/lib/registry-data";
import RegistrySection from "@/components/registry/RegistrySection";
import {
  SECTION_LABELS,
  formatWeddingDate,
  mapUrl,
  safeUrl,
  sitePhotoUrl,
  visibleSections,
  type Section,
} from "@/lib/wedding-site";
import type { SiteLook } from "@/lib/site-templates";
import { headingStyle, lookPattern, templateAssetUrl, themeStyle } from "./theme";

// Knotly's launch metros are all on Eastern time; store a per-wedding zone when that changes.
const TZ = "America/New_York";
const time = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });

// Layout options come from the site's template (wedding-site-templates-admin-spec.md). The
// defaults (hero "photo_full", sections "plain", divider "none", frame "none") are the original page.

function Heading({ look, children }: { look: SiteLook; children: React.ReactNode }) {
  return (
    <>
      {look.motifPath && (
        // eslint-disable-next-line @next/next/no-img-element -- small decorative template image
        <img src={templateAssetUrl(look.motifPath)} alt="" aria-hidden width={48} height={48} className="mx-auto mb-3 h-10 w-auto opacity-90" />
      )}
      <h2 className="text-center text-2xl tracking-wide sm:text-3xl" style={{ color: "var(--ws-accent)", ...headingStyle(look) }}>
        {children}
      </h2>
    </>
  );
}

function Block({ id, look, children }: { id: string; look: SiteLook; children: React.ReactNode }) {
  const style = look.layout.sections;
  return (
    <section id={id} className="mx-auto max-w-2xl scroll-mt-16 px-6 py-14">
      {style === "plain" ? (
        children
      ) : (
        <div
          className="px-6 py-10 sm:px-10"
          style={{
            borderRadius: "var(--ws-radius)",
            ...(style === "cards"
              ? { background: "color-mix(in srgb, var(--ws-soft) 60%, var(--ws-bg))" }
              : { border: "1px solid color-mix(in srgb, var(--ws-accent) 35%, transparent)" }),
          }}
        >
          {children}
        </div>
      )}
    </section>
  );
}

/** Between two sections, when the template has a divider. */
function Divider({ look }: { look: SiteLook }) {
  switch (look.layout.divider) {
    case "none":
      return null;
    case "line":
      return <hr aria-hidden className="mx-auto w-24 border-0 border-t" style={{ borderColor: "color-mix(in srgb, var(--ws-accent) 50%, transparent)" }} />;
    case "motif":
      return look.motifPath ? (
        // eslint-disable-next-line @next/next/no-img-element -- small decorative template image
        <img src={templateAssetUrl(look.motifPath)} alt="" aria-hidden width={32} height={32} className="mx-auto h-7 w-auto opacity-70" />
      ) : (
        <p aria-hidden className="text-center text-lg" style={{ color: "var(--ws-accent)" }}>◆</p>
      );
    case "pattern_band": {
      const bg = lookPattern({ ...look, pattern: look.pattern.kind === "none" ? ({ kind: "builtin", key: "fine_grid", opacity: 0.15 } as const) : { ...look.pattern, opacity: 0.15 } });
      return <div aria-hidden className="h-6 w-full" style={{ backgroundImage: bg ?? undefined }} />;
    }
  }
}

const FRAME: Record<SiteLook["layout"]["photoFrame"], React.CSSProperties> = {
  none: { borderRadius: "var(--ws-radius)" },
  arch: { borderRadius: "999px 999px var(--ws-radius-sm) var(--ws-radius-sm)" },
  circle: { borderRadius: "9999px", aspectRatio: "1 / 1" },
  border: { borderRadius: "var(--ws-radius)", padding: "8px", border: "1px solid var(--ws-accent)", background: "var(--ws-bg)" },
};

type PhotoSrc = (path: string) => string;

export default function WeddingSite({
  site,
  registry = null,
  photoSrc = sitePhotoUrl,
}: {
  site: PublicSite;
  registry?: PublicRegistry | null;
  /** Where photos load from. The admin template preview passes sample images. */
  photoSrc?: PhotoSrc;
}) {
  const date = formatWeddingDate(site.weddingDate);
  const cover = site.photos[0];

  if (site.archived) {
    return (
      <main style={themeStyle(site.look)} className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <h1 className="text-4xl" style={headingStyle(site.look)}>{site.title}</h1>
        {date && <p className="mt-3 opacity-80">{date}</p>}
        <p className="mt-8 max-w-md text-lg">Thank you for celebrating with us.</p>
      </main>
    );
  }

  const sections = visibleSections(site.sections, {
    owned: site.owned,
    hasEvents: site.events.length > 0,
    hasPhotos: site.photos.length > 1 || (site.photos.length === 1 && !site.sections.find((s) => s.type === "hero")?.enabled),
  });
  const shown = sections;
  const nav = shown.filter((s) => s.type !== "hero");

  return (
    <main style={themeStyle(site.look)} className="min-h-dvh">
      {nav.length > 1 && (
        <nav aria-label="Sections" className="sticky top-0 z-10 flex justify-center gap-4 overflow-x-auto px-4 py-3 text-sm backdrop-blur" style={{ background: "color-mix(in srgb, var(--ws-bg) 85%, transparent)" }}>
          {nav.map((s) => (
            <a key={s.type} href={`#${s.type}`} className="whitespace-nowrap opacity-80 hover:opacity-100">
              {SECTION_LABELS[s.type]}
            </a>
          ))}
        </nav>
      )}
      {shown.map((s, i) => (
        <div key={s.type}>
          {i > 0 && shown[i - 1].type !== "hero" && <Divider look={site.look} />}
          <SectionView s={s} site={site} date={date} cover={cover} registry={registry} photoSrc={photoSrc} />
        </div>
      ))}
      <footer className="px-6 py-10 text-center text-xs opacity-60">
        Made with <Link href="/" className="underline">Knotly</Link>
      </footer>
    </main>
  );
}

function SectionView({
  s,
  site,
  date,
  cover,
  registry,
  photoSrc,
}: {
  s: Section;
  site: PublicSite;
  date: string;
  cover?: PublicSite["photos"][number];
  registry: PublicRegistry | null;
  photoSrc: PhotoSrc;
}) {
  switch (s.type) {
    case "hero":
      return <Hero site={site} subtitle={s.subtitle} date={date} cover={cover} photoSrc={photoSrc} />;
    case "story":
      return (
        <Block look={site.look} id="story">
          <Heading look={site.look}>{SECTION_LABELS.story}</Heading>
          <p className="mt-6 text-lg leading-relaxed whitespace-pre-line">{s.text}</p>
        </Block>
      );
    case "schedule":
      return (
        <Block look={site.look} id="schedule">
          <Heading look={site.look}>{SECTION_LABELS.schedule}</Heading>
          <ol className="mt-6 space-y-6">
            {site.events.map((e) => {
              const where = [e.venue, e.address].filter(Boolean).join(", ");
              return (
                <li key={e.id} className="p-5 text-center" style={{ background: "var(--ws-soft)", borderRadius: "var(--ws-radius)" }}>
                  <p className="text-xl">{e.name}</p>
                  {e.starts_at && <p className="mt-1 opacity-80">{time(e.starts_at)}</p>}
                  {where && (
                    <a className="mt-1 block underline" href={mapUrl(where)} target="_blank" rel="noopener noreferrer">
                      {where}
                    </a>
                  )}
                  {e.description && <p className="mt-2 whitespace-pre-line opacity-90">{e.description}</p>}
                  {e.dress_code && (
                    <p className="mt-2 text-sm">
                      <span className="font-semibold">Dress code:</span> {e.dress_code}
                    </p>
                  )}
                  {e.notes && <p className="mt-2 text-sm whitespace-pre-line opacity-80">{e.notes}</p>}
                </li>
              );
            })}
          </ol>
          {site.hiddenEvents > 0 && (
            <p className="mt-4 text-center text-sm opacity-70">Some events are for invited guests. Details are on your invitation.</p>
          )}
        </Block>
      );
    case "travel":
      return (
        <Block look={site.look} id="travel">
          <Heading look={site.look}>{SECTION_LABELS.travel}</Heading>
          <ul className="mt-6 space-y-4">
            {s.items.map((t, i) => {
              const href = safeUrl(t.url);
              return (
                <li key={i} className="p-5" style={{ background: "var(--ws-soft)", borderRadius: "var(--ws-radius)" }}>
                  <p className="text-lg">{t.title}</p>
                  {t.details && <p className="mt-1 text-sm whitespace-pre-line opacity-80">{t.details}</p>}
                  {href && (
                    <a className="mt-2 inline-block text-sm underline" href={href} target="_blank" rel="noopener noreferrer nofollow">
                      Details & booking
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </Block>
      );
    case "party":
      return (
        <Block look={site.look} id="party">
          <Heading look={site.look}>{SECTION_LABELS.party}</Heading>
          <ul className="mt-6 grid grid-cols-2 gap-4 text-center sm:grid-cols-3">
            {s.members.map((m, i) => (
              <li key={i}>
                <p className="text-lg">{m.name}</p>
                {m.role && <p className="text-sm opacity-70">{m.role}</p>}
              </li>
            ))}
          </ul>
        </Block>
      );
    case "traditions":
      return (
        <Block look={site.look} id="traditions">
          <Heading look={site.look}>{SECTION_LABELS.traditions}</Heading>
          <ul className="mt-6 space-y-5">
            {s.items.map((t, i) => (
              <li key={i}>
                <p className="text-lg" style={{ color: "var(--ws-accent)" }}>
                  {t.title}
                </p>
                {t.text && <p className="mt-1 whitespace-pre-line opacity-80">{t.text}</p>}
              </li>
            ))}
          </ul>
        </Block>
      );
    case "faq":
      return (
        <Block look={site.look} id="faq">
          <Heading look={site.look}>{SECTION_LABELS.faq}</Heading>
          <dl className="mt-6 space-y-5">
            {s.items.map((f, i) => (
              <div key={i}>
                <dt className="text-lg">{f.q}</dt>
                <dd className="mt-1 whitespace-pre-line opacity-80">{f.a}</dd>
              </div>
            ))}
          </dl>
        </Block>
      );
    case "gallery": {
      const hero = site.sections.find((x) => x.type === "hero")?.enabled;
      const photos = hero ? site.photos.slice(1) : site.photos;
      return (
        <Block look={site.look} id="gallery">
          <Heading look={site.look}>{SECTION_LABELS.gallery}</Heading>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p) => (
              <li key={p.path}>
                {/* eslint-disable-next-line @next/next/no-img-element -- public CDN image */}
                <img src={photoSrc(p.path)} alt={p.caption || `${site.title} photo`} loading="lazy" decoding="async" className="aspect-square w-full object-cover" style={{ borderRadius: "var(--ws-radius-sm)" }} />
              </li>
            ))}
          </ul>
        </Block>
      );
    }
    case "rsvp":
      return (
        <Block look={site.look} id="rsvp">
          <Heading look={site.look}>{SECTION_LABELS.rsvp}</Heading>
          <p className="mt-4 text-center opacity-80">We hope you can join us. Please let us know either way.</p>
          <p className="mt-6 text-center">
            <a href={`/w/${site.slug}/rsvp`} className="inline-block rounded-full px-8 py-3 font-semibold" style={{ background: "var(--ws-accent)", color: "var(--ws-on-accent)" }}>
              RSVP
            </a>
          </p>
        </Block>
      );
    case "registry":
      return registry && (registry.links.length || registry.funds.length || registry.items.length) ? (
        <Block look={site.look} id="registry">
          <Heading look={site.look}>{SECTION_LABELS.registry}</Heading>
          <RegistrySection slug={site.slug} registry={registry} />
        </Block>
      ) : null;
    case "photos":
      if (isPhotoWallArchived(site.weddingDate)) return null; // closed 3 months after the wedding
      return (
        <Block look={site.look} id="photos">
          <Heading look={site.look}>{SECTION_LABELS.photos}</Heading>
          <p className="mt-4 text-center opacity-80">Took a great photo? Add it to our album. No app or account needed.</p>
          <p className="mt-6 text-center">
            <a href={`/w/${site.slug}/photos`} className="inline-block rounded-full px-8 py-3 font-semibold" style={{ background: "var(--ws-accent)", color: "var(--ws-on-accent)" }}>
              Share your photos
            </a>
          </p>
        </Block>
      );
  }
}

function Hero({
  site,
  subtitle,
  date,
  cover,
  photoSrc,
}: {
  site: PublicSite;
  subtitle?: string;
  date: string;
  cover?: PublicSite["photos"][number];
  photoSrc: PhotoSrc;
}) {
  const look = site.look;
  // Without a cover photo, photo layouts fall back to the original stacked one (just the words).
  const hero = cover || look.layout.hero === "text_only" ? look.layout.hero : "photo_full";
  const meta = [date, site.place].filter(Boolean).join(" · ");
  const words = (
    <>
      <h1 className="text-4xl sm:text-6xl" style={headingStyle(look)}>{site.title}</h1>
      {subtitle && <p className="mt-4 text-lg opacity-80">{subtitle}</p>}
      {meta && <p className="mt-6 text-sm tracking-widest uppercase">{meta}</p>}
    </>
  );
  const img = (className: string, style: React.CSSProperties = {}) =>
    cover && (
      // eslint-disable-next-line @next/next/no-img-element -- public CDN image with known size
      <img
        src={photoSrc(cover.path)}
        alt={cover.caption || site.title}
        width={cover.width}
        height={cover.height}
        fetchPriority="high"
        className={className}
        style={{ ...FRAME[look.layout.photoFrame], ...style }}
      />
    );

  switch (hero) {
    case "photo_overlay":
      return (
        <header id="hero" className="relative isolate flex min-h-[80vh] items-end justify-center overflow-hidden px-6 pt-24 pb-16 text-center text-white">
          {img("absolute inset-0 -z-20 h-full w-full object-cover", { borderRadius: 0, padding: 0, border: 0, aspectRatio: "auto" })}
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/30 to-black/10" />
          <div className="max-w-3xl">{words}</div>
        </header>
      );
    case "photo_split":
      return (
        <header id="hero" className="mx-auto grid max-w-5xl items-center gap-10 px-6 pt-16 pb-10 text-center sm:grid-cols-2 sm:text-left">
          {img("max-h-[70vh] w-full object-cover")}
          <div>{words}</div>
        </header>
      );
    case "framed":
      return (
        <header id="hero" className="px-6 pt-16 pb-10 text-center">
          <div className="mx-auto mb-10 w-full max-w-2xl p-3" style={{ border: "2px solid var(--ws-accent)", borderRadius: "var(--ws-radius)" }}>
            <div className="p-2" style={{ border: "1px solid color-mix(in srgb, var(--ws-accent) 50%, transparent)", borderRadius: "var(--ws-radius-sm)" }}>
              {img("max-h-[65vh] w-full object-cover")}
            </div>
          </div>
          {words}
        </header>
      );
    case "text_only":
      return (
        <header id="hero" className="px-6 pt-24 pb-14 text-center">
          {words}
        </header>
      );
    case "photo_full":
      return (
        <header id="hero" className="px-6 pt-16 pb-10 text-center">
          {img("mx-auto mb-10 max-h-[70vh] w-full max-w-3xl object-cover")}
          {words}
        </header>
      );
  }
}
