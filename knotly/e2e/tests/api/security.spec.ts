// API contracts that must hold on every deployment: crons need CRON_SECRET, webhooks need a
// valid signature, private APIs refuse anonymous callers, input is validated.
import { test, expect } from "../../support/test";

const CRONS = [
  "wallet-holds",
  "public-chats",
  "referrals",
  "escalations",
  "knowledge-recrawl",
  "vendor-scores",
  "task-reminders",
  "admin-digest",
  "photo-retention",
];

test.describe("Cron routes", () => {
  for (const name of CRONS) {
    test(`/api/cron/${name} refuses a call without the cron secret`, { tag: ["@smoke", "@spec:security"] }, async ({ request }) => {
      expect((await request.get(`/api/cron/${name}`)).status()).toBe(401);
      expect((await request.get(`/api/cron/${name}`, { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
    });
  }
});

test.describe("Webhooks", () => {
  test("Stripe webhook rejects an unsigned payload", { tag: ["@smoke", "@spec:pricing-vendor-wallet"] }, async ({ request }) => {
    const res = await request.post("/api/stripe/webhook", {
      data: JSON.stringify({ type: "checkout.session.completed", data: { object: {} } }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status()).toBe(400);
  });

  test("Stripe webhook rejects a forged signature", { tag: ["@regression", "@spec:pricing-vendor-wallet"] }, async ({ request }) => {
    const res = await request.post("/api/stripe/webhook", {
      data: "{}",
      headers: { "content-type": "application/json", "stripe-signature": `t=${Math.floor(Date.now() / 1000)},v1=deadbeef` },
    });
    expect(res.status()).toBe(400);
  });
});

test.describe("Private APIs refuse anonymous callers", () => {
  test("knowledge base", { tag: ["@smoke", "@VW-7", "@spec:security"] }, async ({ request }) => {
    expect((await request.get("/api/knowledge")).status()).toBe(401);
    expect((await request.post("/api/knowledge", { data: {} })).status()).toBe(401);
  });

  test("thread reply", { tag: ["@smoke", "@CP-7", "@spec:security"] }, async ({ request }) => {
    // Valid id + body so the request gets past validation to the auth check.
    const res = await request.post("/api/threads/3f6c1d9e-8b2a-4c5d-9e7f-1a2b3c4d5e6f/reply", { data: { body: "hi" } });
    expect(res.status()).toBe(401);
  });

  test("platform help assistant (no vendorId) needs an account", { tag: ["@smoke", "@CH-1", "@spec:security"] }, async ({ request }) => {
    const messages = [{ id: "m1", role: "user", parts: [{ type: "text", text: "How do I add guests?" }] }];
    expect((await request.post("/api/help", { data: { messages } })).status()).toBe(401);
  });
});

test.describe("Input validation", () => {
  test("sign-in rejects a malformed body with 400, not 500", { tag: ["@regression", "@spec:auth-phase-1"] }, async ({ request }) => {
    const res = await request.post("/api/auth/signin", { data: { method: "email", identifier: "not-an-email", password: "x" } });
    expect(res.status()).toBe(400);
  });

  test("sign-in with an unknown account is a 401 with a generic message", { tag: ["@regression", "@spec:auth-phase-1"] }, async ({ request }) => {
    const res = await request.post("/api/auth/signin", {
      data: { method: "email", identifier: "nobody-e2e@knotly.invalid", password: "Wrong#Password1" },
    });
    expect(res.status()).toBe(401);
    expect(JSON.stringify(await res.json())).not.toMatch(/not found|no user/i); // don't leak which accounts exist
  });
});
