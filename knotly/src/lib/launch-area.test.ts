import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ after: [] as (() => unknown)[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void h.after.push(fn) }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/actions/posting", () => ({ advanceWaves: vi.fn() }));
vi.mock("@/lib/email", () => ({ notify: vi.fn() }));

import { releaseLaunchAreaLeads } from "./launch-area";
import { mockSb } from "./actions/test-utils";

describe("releaseLaunchAreaLeads", () => {
  it("runs one wave per released project and emails the vendor once", async () => {
    h.after.length = 0;
    const { sb } = mockSb({ profiles: { data: { email: "shop@x.co" } } }, { data: [{ project_id: "p1" }, { project_id: "p1" }, { project_id: "p2" }] });
    const wave = vi.fn(async () => ({ asked: 1 }));
    const send = vi.fn(async () => ({}));
    expect(await releaseLaunchAreaLeads("v1", { db: sb, send, wave } as never)).toBe(2);
    await Promise.all(h.after.map((f) => f()));
    expect(wave.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["p1", "p2"]);
    expect(send).toHaveBeenCalledOnce();
    expect((send.mock.calls[0] as unknown[])[0]).toBe("shop@x.co");
  });

  it("does nothing when no leads were waiting", async () => {
    h.after.length = 0;
    const { sb } = mockSb({}, { data: [] });
    const send = vi.fn(async () => ({}));
    expect(await releaseLaunchAreaLeads("v1", { db: sb, send, wave: vi.fn() } as never)).toBe(0);
    expect(h.after).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });
});
