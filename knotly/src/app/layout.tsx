import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import clsx from "clsx";
import "./globals.css";
import { OG_BASE, siteUrl } from "@/lib/site";
import { WebAnalytics } from "@/components/analytics/WebAnalytics";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

// Headings on the public marketing pages (home, /for-vendors, /wedding-vendors): `font-display`.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  weight: ["600", "700", "800"],
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  // Relative image and canonical URLs on any page resolve against the site's real address.
  metadataBase: new URL(siteUrl()),
  title: "Knotly",
  openGraph: { ...OG_BASE },
  twitter: { card: "summary" },
  description: "Wedding planning in the Carolinas: post your wedding once and vendors who are free and fit your budget send you estimates.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={clsx("h-full bg-gray-50 text-gray-900 antialiased", inter.variable, jakarta.variable)}>
      <body className="flex min-h-full flex-col">
        {children}
        <WebAnalytics />
      </body>
    </html>
  );
}
