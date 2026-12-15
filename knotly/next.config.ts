import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

// Baseline security headers for every page. /embed/* sets its own frame-ancestors in src/proxy.ts
// (vendors frame it on their sites), so it's left out of the framing rule.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Common FAQ addresses people and old links use → the one FAQ page (faq-page-spec.md).
  async redirects() {
    return ["/faqs", "/help", "/help/faq", "/frequently-asked-questions"].map((source) => ({ source, destination: "/faq", permanent: true }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/:path((?!embed/).*)", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

// withWorkflow enables "use workflow" / "use step" (src/workflows/*).
export default withWorkflow(nextConfig);
