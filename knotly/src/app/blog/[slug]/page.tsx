// src/app/blog/[slug]/page.tsx — one blog post (admin-blog-spec.md §5). Only live posts render;
// an old address of a renamed post 301s to the new one; anything else is a 404 (drafts are seen
// only in the admin preview). BlogPosting + BreadcrumbList JSON-LD; the sign-up box at the end
// follows the post's audience.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { MarkdownBlocks } from "@/components/blog/Markdown";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, websiteNode } from "@/lib/vendor-seo";
import { coupleCtaLink } from "@/lib/listing";
import { isPublicRelease } from "@/lib/release";
import { AUDIENCE_LABELS, DEFAULT_AUTHOR, blogDate, excerpt, postPath, postTitleTag, type BlogPost } from "@/lib/blog";
import { loadLivePost, relatedPosts } from "@/lib/blog-public";
import { headings, parseMarkdown, readingMinutes } from "@/lib/markdown";
import { mediaUrl } from "@/lib/storage/areas";

// Built on first visit and kept 5 minutes; saving or publishing in Admin refreshes it at once.
export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Params = Promise<{ slug: string }>;

/** Show a table of contents from this many ## sections. */
const TOC_MIN = 4;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const r = await loadLivePost(slug);
  if (!r || !("post" in r)) return { title: "Page not found", robots: { index: false } };
  const p = r.post;
  const base = siteUrl();
  const url = `${base}${postPath(p.slug)}`;
  const description = excerpt(p, 155);
  const image = p.cover_path ? mediaUrl("sites", p.cover_path, base) : undefined;
  return {
    title: { absolute: postTitleTag(p, SITE_NAME) },
    description,
    alternates: { canonical: url },
    openGraph: {
      ...OG_BASE,
      type: "article",
      url,
      title: p.seo_title || p.title,
      description,
      publishedTime: p.publish_at ?? undefined,
      modifiedTime: p.modified_at ?? p.publish_at ?? undefined,
      authors: [p.author_name],
      ...(image && { images: [{ url: image, alt: p.cover_alt ?? "" }] }),
    },
    twitter: { card: "summary_large_image", title: p.seo_title || p.title, description, ...(image && { images: [image] }) },
  };
}

function postJsonLd(p: BlogPost, base: string) {
  const url = `${base}${postPath(p.slug)}`;
  const org = { "@id": `${base}/#organization` };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#article`,
        headline: p.title,
        description: excerpt(p, 155),
        url,
        mainEntityOfPage: url,
        datePublished: p.publish_at,
        dateModified: p.modified_at ?? p.publish_at,
        ...(p.cover_path && { image: mediaUrl("sites", p.cover_path, base) }),
        ...(p.primary_keyword && { keywords: p.primary_keyword }),
        author: p.author_name === DEFAULT_AUTHOR ? org : { "@type": "Person", name: p.author_name },
        publisher: org,
        isPartOf: { "@id": `${base}/blog#blog` },
        inLanguage: "en-US",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: base },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${base}/blog` },
          { "@type": "ListItem", position: 3, name: p.title, item: url },
        ],
      },
      websiteNode(base, SITE_NAME),
    ],
  };
}

function CtaBox({ audience }: { audience: BlogPost["audience"] }) {
  const open = isPublicRelease();
  const couple = coupleCtaLink({ open });
  const vendor = (
    <div className="rounded-2xl bg-gray-900 p-6 text-white sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-300">For wedding vendors</p>
      <h2 className="mt-2 font-display text-2xl font-bold">Get wedding leads in Charlotte, free to join</h2>
      <p className="mt-2 text-gray-300">Couples post their date, budget and venue once. You see the ones that match and pay only when a couple opens your estimate.</p>
      <Button href="/for-vendors" look="white" size="lg" className="mt-5">
        See how vendor leads work
      </Button>
    </div>
  );
  const coupleBox = (
    <div className="rounded-2xl bg-cyan-50 p-6 ring-1 ring-cyan-100 sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-cyan-800">For couples</p>
      <h2 className="mt-2 font-display text-2xl font-bold text-gray-900">
        {open ? "Get free estimates from Charlotte wedding vendors" : "Get free estimates when we open"}
      </h2>
      <p className="mt-2 text-gray-700">Post your wedding once. Photographers, DJs, florists and more who are free on your date send you estimates.</p>
      <Button href={couple.href} size="lg" className="mt-5">
        {couple.label}
      </Button>
    </div>
  );
  if (audience === "vendor") return vendor;
  if (audience === "couple") return coupleBox;
  return (
    <div className="space-y-4">
      {coupleBox}
      {vendor}
    </div>
  );
}

export default async function BlogPostPage({ params }: { params: Params }) {
  const { slug } = await params;
  const r = await loadLivePost(slug);
  if (!r) notFound();
  if ("redirect" in r) permanentRedirect(postPath(r.redirect));
  const p = r.post;

  const blocks = parseMarkdown(p.body_md);
  const toc = headings(blocks, 2);
  const minutes = readingMinutes(blocks);
  const related = await relatedPosts(p);
  const base = siteUrl();
  const updated = p.modified_at && p.publish_at && p.modified_at > p.publish_at ? p.modified_at : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        <article className="py-12 sm:py-16">
          <Container>
            <div className="mx-auto max-w-3xl">
              <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
                <ol className="flex flex-wrap gap-2">
                  <li>
                    <Link href="/" className="hover:text-gray-900">Home</Link>
                  </li>
                  <li aria-hidden="true">›</li>
                  <li>
                    <Link href="/blog" className="hover:text-gray-900">Blog</Link>
                  </li>
                  <li aria-hidden="true">›</li>
                  <li aria-current="page" className="text-gray-700">{p.title}</li>
                </ol>
              </nav>
              <p className="mt-6 text-sm font-semibold uppercase tracking-wide text-cyan-700">{AUDIENCE_LABELS[p.audience]}</p>
              <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">{p.title}</h1>
              <p className="mt-5 text-sm text-gray-500">
                By {p.author_name}
                {p.publish_at && (
                  <>
                    {" · "}
                    <time dateTime={p.publish_at}>{blogDate(p.publish_at)}</time>
                  </>
                )}
                {updated && (
                  <>
                    {" · Updated "}
                    <time dateTime={updated}>{blogDate(updated)}</time>
                  </>
                )}
                {` · ${minutes} min read`}
              </p>
              {p.cover_path && (
                // eslint-disable-next-line @next/next/no-img-element -- resized WebP behind /media; fixed ratio so nothing shifts
                <img
                  src={mediaUrl("sites", p.cover_path)}
                  alt={p.cover_alt ?? ""}
                  fetchPriority="high"
                  className="mt-8 aspect-[1200/630] w-full rounded-2xl bg-gray-100 object-cover ring-1 ring-gray-200"
                />
              )}

              {toc.length >= TOC_MIN && (
                <nav aria-label="In this post" className="mt-8 rounded-2xl bg-gray-50 p-5 ring-1 ring-gray-200">
                  <p className="text-sm font-semibold text-gray-900">In this post</p>
                  <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-gray-700">
                    {toc.map((h) => (
                      <li key={h.id}>
                        <a href={`#${h.id}`} className="hover:text-cyan-700 hover:underline">
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              <div className="mt-4">
                <MarkdownBlocks blocks={blocks} />
              </div>

              <div className="mt-14">
                <CtaBox audience={p.audience} />
              </div>
            </div>
          </Container>
        </article>

        {related.length > 0 && (
          <section aria-labelledby="related" className="border-t border-gray-100 bg-gray-50 py-14">
            <Container>
              <div className="mx-auto max-w-5xl">
                <h2 id="related" className="font-display text-2xl font-bold text-gray-900">
                  Keep reading
                </h2>
                <div className="mt-6 grid gap-6 sm:grid-cols-3">
                  {related.map((x) => (
                    <Link key={x.id} href={postPath(x.slug)} className="group rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200/70 hover:shadow-md">
                      <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">{AUDIENCE_LABELS[x.audience]}</p>
                      <p className="mt-2 font-display text-lg font-bold leading-snug text-gray-900 group-hover:text-cyan-800">{x.title}</p>
                      <p className="mt-2 text-sm text-gray-600">{excerpt(x, 120)}</p>
                    </Link>
                  ))}
                </div>
              </div>
            </Container>
          </section>
        )}
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(postJsonLd(p, base)) }} />
    </div>
  );
}
