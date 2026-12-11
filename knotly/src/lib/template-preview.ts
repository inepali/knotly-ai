// src/lib/template-preview.ts — sample content for the Admin → Templates live preview: a made-up
// couple, three events and placeholder "photos" drawn as SVG (no real people, no stock images).
import type { PublicSite } from "./public-site";
import type { SiteLook } from "./site-templates";
import { defaultSections, normalizeSections, type Section, type SitePhoto } from "./wedding-site";

/** postMessage protocol between the designer and its preview iframe (same origin only). */
export const PREVIEW_MSG = "knotly-template-preview";
export type PreviewMessage = { type: typeof PREVIEW_MSG; look: SiteLook; sections: Section[]; site: PublicSite | null };

type Scene = { sky: [string, string]; hills: [string, string]; sun: string };
const SCENES: Record<string, Scene> = {
  "sample/dusk.svg": { sky: ["#f6c9a8", "#b8869a"], hills: ["#7d5a6b", "#4c3a4f"], sun: "#fde7c4" },
  "sample/garden.svg": { sky: ["#dfe9d8", "#a9c3a2"], hills: ["#6f8f68", "#3f5a3d"], sun: "#fff8e1" },
  "sample/coast.svg": { sky: ["#cfe3ee", "#8fb3c9"], hills: ["#5d7f94", "#35556a"], sun: "#ffffff" },
  "sample/city.svg": { sky: ["#e8dccd", "#c4a98c"], hills: ["#8c6f57", "#5a4637"], sun: "#fff2dc" },
};

function sceneSvg({ sky, hills, sun }: Scene, w: number, h: number) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1200 800">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>` +
    `<rect width="1200" height="800" fill="url(#s)"/><circle cx="840" cy="300" r="90" fill="${sun}" opacity=".85"/>` +
    `<path d="M0 560C200 470 380 520 560 480S900 400 1200 470V800H0z" fill="${hills[0]}"/>` +
    `<path d="M0 650C240 600 420 660 640 610S1000 560 1200 620V800H0z" fill="${hills[1]}"/>` +
    "</svg>"
  );
}

/** A data: URL for a sample photo path, or null when the path isn't a sample. */
export function samplePhotoSrc(path: string): string | null {
  const scene = SCENES[path];
  return scene ? `data:image/svg+xml,${encodeURIComponent(sceneSvg(scene, 1200, 800))}` : null;
}

const PHOTOS: SitePhoto[] = Object.keys(SCENES).map((path) => ({ path, width: 1200, height: 800, caption: "" }));

function sampleSections(): Section[] {
  return normalizeSections(
    defaultSections("We met at a friend's Diwali party and talked about mangoes for three hours. Five years later, here we are.").map((s) => {
      switch (s.type) {
        case "travel":
          return { ...s, enabled: true, items: [{ title: "The Example Hotel", details: "A room block is held until September 1.", url: "" }] };
        case "party":
          return { ...s, enabled: true, members: [{ name: "Maya", role: "Maid of honor" }, { name: "Dev", role: "Best man" }, { name: "Ana", role: "Bridesmaid" }] };
        case "faq":
          return { ...s, enabled: true, items: [{ q: "What should I wear?", a: "Each event has its own dress code. Bright colors are welcome!" }] };
        default:
          return s;
      }
    })
  );
}

/** The sample wedding the designer previews, drawn with the given look. */
export function sampleSite(look: SiteLook, starter?: Section[]): PublicSite {
  return {
    projectId: "00000000-0000-4000-8000-000000000000",
    slug: "sample",
    theme: "classic",
    look,
    title: "Asha & Daniel",
    sections: starter?.length ? mergeStarter(starter, sampleSections()) : sampleSections(),
    photos: PHOTOS,
    passwordHash: null,
    indexable: false,
    weddingDate: "2027-10-16",
    place: "The Example Estate · Charlotte, NC",
    events: [
      { id: "e1", name: "Mehndi", starts_at: "2027-10-14T22:00:00Z", venue: "Family home", address: "", notes: "Close family and friends.", description: "", dress_code: "", visibility: "everyone" },
      { id: "e2", name: "Ceremony", starts_at: "2027-10-16T15:00:00Z", venue: "The Example Estate", address: "Charlotte, NC", notes: "", description: "", dress_code: "", visibility: "everyone" },
      { id: "e3", name: "Reception", starts_at: "2027-10-16T23:00:00Z", venue: "The Example Estate", address: "Charlotte, NC", notes: "Dinner and dancing.", description: "", dress_code: "", visibility: "everyone" },
    ],
    hiddenEvents: 0,
    owned: ["website", "rsvp", "registry", "photo_share"],
    archived: false,
  };
}

/** The template's starter sections in their order, filled with sample text where they're empty. */
function mergeStarter(starter: Section[], sample: Section[]): Section[] {
  return starter.map((s) => {
    const fill = sample.find((x) => x.type === s.type);
    if (!fill) return s;
    switch (s.type) {
      case "story":
        return { ...s, text: s.text.trim() || (fill as typeof s).text };
      case "travel":
      case "faq":
        return { ...s, items: s.items.length ? s.items : (fill as typeof s).items } as Section;
      case "party":
        return { ...s, members: s.members.length ? s.members : (fill as typeof s).members };
      default:
        return s;
    }
  });
}
