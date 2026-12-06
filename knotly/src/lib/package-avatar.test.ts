import { describe, expect, it } from "vitest";
import { centerSquare, isOwnPackageAvatarPath, packageAvatarAlt, packageAvatarPath, packageAvatarUrl } from "./package-avatar";
import { isSafePath } from "./storage/areas";

const ME = "123e4567-e89b-42d3-a456-426614174000";
const FILE = "9b2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f";
const OTHER = "223e4567-e89b-42d3-a456-426614174000";

describe("packageAvatarPath / isOwnPackageAvatarPath", () => {
  it("builds paths the vendor owns and the /media route serves", () => {
    const webp = packageAvatarPath(ME, FILE, "image/webp");
    const jpg = packageAvatarPath(ME, FILE, "image/jpeg");
    expect(webp).toBe(`${ME}/${FILE}-pkg.webp`);
    expect(jpg).toBe(`${ME}/${FILE}-pkg.jpg`);
    expect(isOwnPackageAvatarPath(ME, webp)).toBe(true);
    expect(isSafePath(webp)).toBe(true);
  });

  it("refuses other vendors' files and portfolio photos", () => {
    expect(isOwnPackageAvatarPath(ME, `${OTHER}/${FILE}-pkg.webp`)).toBe(false);
    expect(isOwnPackageAvatarPath(ME, `${ME}/${FILE}.webp`)).toBe(false); // a portfolio photo
    expect(isOwnPackageAvatarPath(ME, `${ME}/${FILE}-thumb.webp`)).toBe(false);
    expect(isOwnPackageAvatarPath(ME, `${ME}/../${FILE}-pkg.webp`)).toBe(false);
  });
});

describe("packageAvatarUrl", () => {
  it("is null without an image, so the card shows the Knotly mark (never the vendor logo)", () => {
    expect(packageAvatarUrl({})).toBeNull();
    expect(packageAvatarUrl({ avatar_path: null, avatar_updated_at: "2026-12-06T00:00:00Z" })).toBeNull();
  });

  it("points at /media/portfolio with a version after a change", () => {
    const path = `${ME}/${FILE}-pkg.webp`;
    expect(packageAvatarUrl({ avatar_path: path })).toBe(`/media/portfolio/${path}`);
    expect(packageAvatarUrl({ avatar_path: path, avatar_updated_at: "2026-12-06T01:02:03Z" })).toBe(
      `/media/portfolio/${path}?v=2026-12-06T01%3A02%3A03Z`
    );
  });
});

describe("centerSquare", () => {
  it("keeps the middle of landscape and portrait images", () => {
    expect(centerSquare(600, 400)).toEqual({ sx: 100, sy: 0, side: 400 });
    expect(centerSquare(400, 600)).toEqual({ sx: 0, sy: 100, side: 400 });
    expect(centerSquare(256, 256)).toEqual({ sx: 0, sy: 0, side: 256 });
  });
});

it("packageAvatarAlt names the package and business", () => {
  expect(packageAvatarAlt("Signature", "Big Day Story")).toBe("Signature package, Big Day Story");
  expect(packageAvatarAlt("Signature")).toBe("Signature package");
});
