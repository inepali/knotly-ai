// src/app/blog/page.tsx — /blog: live posts, newest first, 12 a page (admin-blog-spec.md §5).
// ?page=2 pages through; ?for=vendor / ?for=couple filters (filtered views stay out of search).
// Public during Phase 1 too: vendor posts are the point of Phase 1.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { chipClasses } from "@/components/ui/fields";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, websiteNode } from "@/lib/vendor-seo";
import { AUDIENCE_LABELS, BLOG_PAGE_SIZE, blogDate, excerpt, postPath, type BlogAudience } from "@/lib/blog";
import { loadLivePosts, type PostCard } from "@/lib/blog-public";
import { mediaUrl } from "@/lib/storage/areas";

// Scheduled posts appear within five minutes of their time; a publish in Admin refreshes at once.
export const revalidate = 300;

const TITLE = `Wedding Planning & Wedding Vendor Tips | ${SITE_NAME} Blog`;
const DESCRIPTION =
  "Wedding planning advice for Charlotte and Carolinas couples, and business tips for wedding vendors: costs, questions to ask, and how to book more weddings.";

type Search = Promise<{ page?: string; for?: string }>;

const FILTERS: { key: BlogAudience | null; label: string }[] = [
  { key: null, label: "All" },
  { key: "couple", label: "For couples" },
  { key: "vendor", label: "For vendors" },
];

function parse(sp: { page?: string; for?: string }) {
  const page = sp.page && /^\d{1,4}$/.test(sp.page) ? Number(sp.page) : 1;
  const audience: BlogAudience | null = sp.for === "vendor" || sp.for === "couple" ? sp.for : null;
  return { page: Math.max(1, page), audience };
}

const hrefFor = (page: number, audience: BlogAudience | null) => {
  const q = new URLSearchParams();
  if (audience) q.set("for", audience);
  if (page > 1) q.set("page", String(page));
  return q.size ? `/blog?${q}` : "/blog";
};

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { page, audience } = parse(await searchParams);
  const base = siteUrl();
  const url = `${base}${hrefFor(page, null)}`;
  const title = page > 1 ? `${TITLE} (page ${page})` : TITLE;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: url },
    // Filtered views repeat the main list: followed, not indexed.
    robots: audience ? { index: false, follow: true } : undefined,
    openGraph: { ...OG_BASE, url, title, description: DESCRIPTION },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

function Card({ p }: { p: PostCard }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200/70 transition hover:shadow-md">
      <Link href={postPath(p.slug)} className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700">
        {p.cover_path ? (
          // eslint-disable-next-line @next/next/no-img-element -- blog covers are resized WebP behind /media
          <img src={mediaUrl("sites", p.cover_path)} alt={p.cover_alt ?? ""} loading="lazy" className="aspect-[1200/630] w-full bg-gray-100 object-cover" />
        ) : (
          <div className="aspect-[1200/630] w-full bg-gradient-to-br from-cyan-50 to-violet-100" aria-hidden="true" />
        )}
        <div className="flex flex-1 flex-col p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">{AUDIENCE_LABELS[p.audience]}</p>
          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-gray-900 group-hover:text-cyan-800">{p.title}</h2>
          <p className="mt-2 flex-1 text-sm leading-6 text-gray-600">{excerpt(p)}</p>
          {p.publish_at && <p className="mt-4 text-xs text-gray-500">{blogDate(p.publish_at)}</p>}
        </div>
      </Link>
    </article>
  );
}

export default async function BlogIndexPage({ searchParams }: { searchParams: Search }) {
  const { page, audience } = parse(await searchParams);
  const { posts, total } = await loadLivePosts({ page, audience });
  const pages = Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE));
  if (page > pages) notFound();

  const base = siteUrl();
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${base}/blog#blog`,
        url: `${base}/blog`,
        name: `${SITE_NAME} Blog`,
        description: DESCRIPTION,
        publisher: { "@id": `${base}/#organization` },
        isPartOf: { "@id": `${base}/#website` },
        blogPost: posts.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${base}${postPath(p.slug)}`, datePublished: p.publish_at })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: base },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${base}/blog` },
        ],
      },
      websiteNode(base, SITE_NAME),
    ],
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        <section className="py-12 sm:py-16">
          <Container>
            <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
              <ol className="flex gap-2">
                <li>
                  <Link href="/" className="hover:text-gray-900">Home</Link>
                </li>
                <li aria-hidden="true">›</li>
                <li aria-current="page" className="text-gray-700">Blog</li>
              </ol>
            </nav>
            <h1 className="mt-5 max-w-3xl font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">
              {SITE_NAME} Blog: wedding planning and wedding business tips
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-gray-600">
              Real costs, smart questions and planning advice for Charlotte and Carolinas couples, plus practical tips for the
              wedding vendors who make the day happen.
            </p>
            <nav aria-label="Filter posts" className="mt-8 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Link key={f.label} href={hrefFor(1, f.key)} className={chipClasses(audience === f.key)} aria-current={audience === f.key ? "page" : undefined}>
                  {f.label}
                </Link>
              ))}
            </nav>

            {posts.length ? (
              <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {posts.map((p) => (
                  <Card key={p.id} p={p} />
                ))}
              </div>
            ) : (
              <p className="mt-10 rounded-2xl bg-gray-50 px-6 py-10 text-center text-gray-600 ring-1 ring-gray-200">
                The first posts are on their way. Check back soon.
              </p>
            )}

            {pages > 1 && (
              <nav aria-label="Pages" className="mt-10 flex items-center justify-between text-sm">
                {page > 1 ? (
                  <Link rel="prev" href={hrefFor(page - 1, audience)} className="font-semibold text-cyan-700 hover:underline">
                    ← Newer posts
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-gray-500">
                  Page {page} of {pages}
                </span>
                {page < pages ? (
                  <Link rel="next" href={hrefFor(page + 1, audience)} className="font-semibold text-cyan-700 hover:underline">
                    Older posts →
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </Container>
        </section>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
    </div>
  );
}
