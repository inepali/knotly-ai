// src/lib/places.ts — Google Places (API New), server side only.
// Couples pick a venue (or, before booking, a wedding area); vendors pick their home city; the
// public-page contact card asks where the wedding is. The browser never calls Google: it goes
// through /api/places/autocomplete, and saves send only the place id, which the server looks up
// again here. Coordinates from the browser are never trusted.
// Spec: vendor-service-area-spec.md. Key: GOOGLE_PLACES_API_KEY (server env, Places API (New) only).
import "server-only";

export type PlaceKind = "venue" | "city";

export type PlaceSuggestion = { placeId: string; main: string; secondary: string | null };

export type Place = { placeId: string; name: string; address: string | null; label: string; lat: number; lng: number };

const BASE = "https://places.googleapis.com/v1";
const key = () => process.env.GOOGLE_PLACES_API_KEY;

/** Without a key, place pickers fall back to plain text and distance uses the metro's center. */
export const placesEnabled = () => !!key();

/** Session tokens tie autocomplete calls to one details call (billed as one session). */
export const isSessionToken = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(s);

/** Place ids are opaque; keep them to the characters Google uses. */
export const isPlaceId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(s);

type AutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
    };
  }[];
};

export function parseSuggestions(json: AutocompleteResponse): PlaceSuggestion[] {
  return (json.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => !!p?.placeId && isPlaceId(p.placeId))
    .map((p) => ({
      placeId: p.placeId!,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: p.structuredFormat?.secondaryText?.text ?? null,
    }))
    .filter((p) => p.main)
    .slice(0, 5);
}

type DetailsResponse = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  types?: string[];
};

const CITYISH = new Set(["locality", "postal_town", "administrative_area_level_3", "sublocality", "neighborhood"]);

export function parseDetails(json: DetailsResponse, kind: PlaceKind): Place | null {
  const lat = json.location?.latitude;
  const lng = json.location?.longitude;
  const name = json.displayName?.text?.trim();
  if (!json.id || !name || typeof lat !== "number" || typeof lng !== "number") return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const address = json.formattedAddress?.trim() || null;
  // "Charlotte, NC" for a city; "Crystal Ballroom, Asheville, NC" style for a venue.
  const short = json.shortFormattedAddress?.trim() || address;
  const isCity = (json.types ?? []).some((t) => CITYISH.has(t));
  const label =
    kind === "city" || isCity
      ? cityLabel(address) ?? name
      : short && !short.startsWith(name)
        ? `${name}, ${short}`
        : (short ?? name);
  return { placeId: json.id, name, address, label: label.slice(0, 200), lat, lng };
}

/** "Charlotte, NC 28202, USA" → "Charlotte, NC". Null when it doesn't look like a US address. */
export function cityLabel(address: string | null): string | null {
  if (!address) return null;
  const parts = address.split(",").map((p) => p.trim());
  if (parts.at(-1) === "USA") parts.pop();
  if (parts.length < 2) return null;
  const state = parts.at(-1)!.split(" ")[0];
  return /^[A-Z]{2}$/.test(state) ? `${parts.at(-2)}, ${state}` : null;
}

export async function autocomplete(input: string, kind: PlaceKind, sessionToken: string): Promise<PlaceSuggestion[]> {
  const k = key();
  if (!k) return [];
  const res = await fetch(`${BASE}/places:autocomplete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": k },
    body: JSON.stringify({
      input: input.slice(0, 120),
      sessionToken,
      includedRegionCodes: ["us"],
      ...(kind === "city" ? { includedPrimaryTypes: ["(cities)"] } : {}),
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    console.error("[places] autocomplete", res.status);
    return [];
  }
  return parseSuggestions((await res.json()) as AutocompleteResponse);
}

/** Look up a place the browser picked. Null when unknown (or Places isn't set up). */
export async function placeDetails(placeId: string, kind: PlaceKind, sessionToken?: string | null): Promise<Place | null> {
  const k = key();
  if (!k || !isPlaceId(placeId)) return null;
  const qs = sessionToken && isSessionToken(sessionToken) ? `?sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const res = await fetch(`${BASE}/places/${encodeURIComponent(placeId)}${qs}`, {
    headers: {
      "X-Goog-Api-Key": k,
      "X-Goog-FieldMask": "id,displayName,formattedAddress,shortFormattedAddress,location,types",
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    console.error("[places] details", res.status);
    return null;
  }
  return parseDetails((await res.json()) as DetailsResponse, kind);
}

/** PostGIS EWKT for a geography(point) column. */
export const pointWkt = (p: Pick<Place, "lat" | "lng">) => `SRID=4326;POINT(${p.lng} ${p.lat})`;

export type PlaceRating = { rating: number; count: number };

export function parseRating(json: { rating?: number; userRatingCount?: number }): PlaceRating | null {
  const rating = json.rating;
  const count = json.userRatingCount;
  if (typeof rating !== "number" || typeof count !== "number" || count < 1 || rating < 1 || rating > 5) return null;
  return { rating: Math.round(rating * 10) / 10, count: Math.floor(count) };
}

/**
 * A vendor's live Google rating for their public page (vendor-social-links-knotly-score-spec.md).
 * Google's terms don't let us keep this, so it's fetched on every request and never stored or
 * cached (only the place id is kept). Null when unknown, unrated, or Places isn't set up.
 */
export async function placeRating(placeId: string): Promise<PlaceRating | null> {
  const k = key();
  if (!k || !isPlaceId(placeId)) return null;
  try {
    const res = await fetch(`${BASE}/places/${encodeURIComponent(placeId)}`, {
      headers: { "X-Goog-Api-Key": k, "X-Goog-FieldMask": "rating,userRatingCount" },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.error("[places] rating", res.status);
      return null;
    }
    return parseRating((await res.json()) as { rating?: number; userRatingCount?: number });
  } catch (e) {
    console.error("[places] rating", e instanceof Error ? e.message : e);
    return null;
  }
}
