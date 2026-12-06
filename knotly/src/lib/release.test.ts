import { describe, expect, it } from "vitest";
import { betaCoupleEmails, canCreateCouple, isPublicRelease } from "./release";

describe("isPublicRelease", () => {
  it("is on only for the string true", () => {
    for (const v of ["true", "TRUE", " true ", "True"]) expect(isPublicRelease({ PUBLIC_RELEASE: v })).toBe(true);
    for (const v of ["false", "1", "yes", "", "on", undefined])
      expect(isPublicRelease({ PUBLIC_RELEASE: v })).toBe(false);
    expect(isPublicRelease({})).toBe(false);
  });
});

describe("canCreateCouple", () => {
  const closed = { PUBLIC_RELEASE: "false", PUBLIC_RELEASE_BETA_EMAILS: " Ana@Example.com, bo@x.co ,," };
  it("lets everyone in after release", () => {
    expect(canCreateCouple("anyone@x.co", { PUBLIC_RELEASE: "true" })).toBe(true);
    expect(canCreateCouple(null, { PUBLIC_RELEASE: "true" })).toBe(true);
  });
  it("lets only beta emails in before release", () => {
    expect(betaCoupleEmails(closed)).toEqual(["ana@example.com", "bo@x.co"]);
    expect(canCreateCouple("ana@example.com", closed)).toBe(true);
    expect(canCreateCouple(" ANA@example.COM ", closed)).toBe(true);
    expect(canCreateCouple("other@x.co", closed)).toBe(false);
    expect(canCreateCouple(null, closed)).toBe(false);
    expect(canCreateCouple("", closed)).toBe(false);
  });
});

describe("one place reads the switch", () => {
  it("no file but src/lib/release.ts reads PUBLIC_RELEASE", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/release(\.test)?\.ts$/.test(name) && !/\.test\.ts$/.test(name))
          if (/env\.PUBLIC_RELEASE/.test(readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    walk(join(process.cwd(), "src"));
    expect(offenders).toEqual([]);
  });
});
