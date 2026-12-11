// src/components/analytics/WebAnalytics.tsx: Vercel Web Analytics for every page.
// A client component so it can pass beforeSend (a function) to the tracker; the root layout is a
// server component. Page views go out with private tokens and query strings removed.
"use client";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { redactAnalyticsUrl } from "@/lib/analytics-redact";

const beforeSend = (event: BeforeSendEvent): BeforeSendEvent | null => ({ ...event, url: redactAnalyticsUrl(event.url) });

export function WebAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
