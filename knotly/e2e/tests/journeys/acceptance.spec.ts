// End-to-end acceptance scenarios (docs/spec.md §12) and cross-role flows from the Project specs.
// Each is a `fixme` until it can run without real Stripe/Twilio/AI calls; the steps are written out
// so the functional-tester agent (or a human) can implement them. A fixme is a visible gap, tracked
// in e2e/COVERAGE.md — not a pass.
import { test } from "../../support/test";

test.describe("Spec §12 acceptance scenarios", () => {
  test.fixme("1. Zero-AI booking — request a package for an open date → hold + offer + activity, no model call", { tag: ["@journey", "@VA-1", "@CP-6"] }, async () => {
    // couple (e2e) requests E2E Package for an open date → within 60s: availability hold row,
    // offer message in thread, activity row, vendor notification; agent_audit_log has no model call.
    // Needs: AGENT_KILL_SWITCH unset on preview + a deterministic "templated path" seam.
  });

  test.fixme("2. KB answer — stored answer returned verbatim, no model call", { tag: ["@journey", "@VA-2", "@VW-7"] }, async () => {
    // vendor KB has "Do you travel to Asheville?" → couple asks → reply equals stored text exactly.
  });

  test.fixme("3. AI fallback → Leads/Needs you draft → approve → add to KB → next ask answered from KB", { tag: ["@journey", "@VA-3"] }, async () => {
    // Needs an AI stub (AI_PROVIDER=mock) so no tokens are spent.
  });

  test.fixme("4. Rule hit — 300 guests with an 'over 250' rule escalates; holding reply after SLA", { tag: ["@journey", "@VA-4", "@spec:ai-launch-plan"] }, async () => {});

  test.fixme("5. Contract to booked — accept → sign → auto-countersign → budget/checklist/calendar/docs update", { tag: ["@journey", "@VW-6", "@CO-1", "@CO-2"] }, async () => {});

  test.fixme("6. Calls and texts — book a call slot; SMS reminder; STOP disables texts", { tag: ["@journey", "@VW-3"] }, async () => {
    // Needs Twilio test credentials or an SMS stub.
  });

  test.fixme("7. Follow-up — no reply 3 days after offer sends follow-up 1; a reply cancels follow-up 2", { tag: ["@journey", "@VA-1"] }, async () => {
    // Drive time by calling /api/cron/escalations with CRON_SECRET after back-dating rows via service role.
  });

  test.fixme("8. Pause — paused agent turns a new request into a Leads item, nothing sent", { tag: ["@journey", "@VA-4"] }, async () => {});

  test.fixme("9. Organize — CSV guest import, publish website, guest RSVPs on a phone, Overview RSVP card updates", { tag: ["@journey", "@CG-1", "@CG-2", "@spec:client-add-ons"] }, async () => {
    // Website/RSVP are paid add-ons: unlock via the dev add-on switch (README "Testing add-ons without Stripe").
  });

  test.fixme("10. Help limits — draft 'Our story', Insert fills the form, 31st message shows the limit", { tag: ["@journey", "@CH-1"] }, async () => {
    // Back-fill help_usage via service role to 30 instead of sending 30 real messages.
  });
});

test.describe("Marketplace loop (form-first, wallet)", () => {
  test.fixme("couple posts needs → matching vendor sends estimate ($1 held) → couple opens → $1 charged once → contact revealed", { tag: ["@journey", "@spec:form-first-migration", "@spec:pricing-vendor-wallet"] }, async () => {
    // Needs a second e2e couple + an e2e vendor in a dedicated metro so posting never reaches real vendors.
  });

  test.fixme("out-of-area lead shows the alert and is free to pass", { tag: ["@journey", "@spec:vendor-service-area"] }, async () => {});

  test.fixme("public-page chat lead → $1 fee; held for unverified out-of-area vendor", { tag: ["@journey", "@spec:vendor-public-agent-chat", "@spec:phased-launch"] }, async () => {});

  test.fixme("partner invite → partner joins the same wedding and sees Our Wedding", { tag: ["@journey", "@spec:couple-partner-access"] }, async () => {});

  test.fixme("PUBLIC_RELEASE=false → couple sign-up shows the waitlist; vendor sign-up works", { tag: ["@journey", "@spec:phased-launch"] }, async () => {
    // Depends on the preview's env; assert whichever mode the deployment reports.
  });
});
