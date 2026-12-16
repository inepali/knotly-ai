// src/components/blog/Markdown.tsx — draws a parsed blog post (src/lib/markdown.ts). Plain React
// elements only (no dangerouslySetInnerHTML), so a post can't inject markup. No hooks: the public
// page renders it on the server and the admin editor's preview in the browser, identically.
import Link from "next/link";
import type { Block, Inline } from "@/lib/markdown";

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.type) {
          case "text":
            return <span key={i}>{n.value}</span>;
          case "br":
            return <br key={i} />;
          case "strong":
            return (
              <strong key={i} className="font-semibold text-gray-900">
                <Inlines nodes={n.children} />
              </strong>
            );
          case "em":
            return (
              <em key={i}>
                <Inlines nodes={n.children} />
              </em>
            );
          case "code":
            return (
              <code key={i} className="rounded bg-gray-100 px-1 py-0.5 font-mono text-[0.9em] text-gray-800">
                {n.value}
              </code>
            );
          case "link": {
            const cls = "font-medium text-cyan-700 underline decoration-cyan-700/30 underline-offset-2 hover:decoration-cyan-700";
            if (n.external)
              return (
                <a key={i} href={n.href} className={cls} target="_blank" rel="noopener">
                  <Inlines nodes={n.children} />
                </a>
              );
            return (
              <Link key={i} href={n.href} className={cls}>
                <Inlines nodes={n.children} />
              </Link>
            );
          }
        }
      })}
    </>
  );
}

const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

export function MarkdownBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const cls =
              b.level === 2
                ? "mt-12 scroll-mt-8 font-display text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
                : b.level === 3
                  ? "mt-8 scroll-mt-8 text-xl font-semibold text-gray-900"
                  : "mt-6 scroll-mt-8 text-lg font-semibold text-gray-900";
            const H = `h${b.level}` as "h2" | "h3" | "h4";
            return (
              <H key={i} id={b.id} className={cls}>
                <Inlines nodes={b.children} />
              </H>
            );
          }
          case "paragraph":
            return (
              <p key={i} className="mt-5 text-lg leading-8 text-gray-700">
                <Inlines nodes={b.children} />
              </p>
            );
          case "list": {
            const items = b.items.map((it, n) => (
              <li key={n} className="pl-1">
                <Inlines nodes={it} />
              </li>
            ));
            return b.ordered ? (
              <ol key={i} start={b.start} className="mt-5 list-decimal space-y-2 pl-6 text-lg leading-8 text-gray-700 marker:text-gray-500">
                {items}
              </ol>
            ) : (
              <ul key={i} className="mt-5 list-disc space-y-2 pl-6 text-lg leading-8 text-gray-700 marker:text-gray-400">
                {items}
              </ul>
            );
          }
          case "quote":
            return (
              <blockquote key={i} className="mt-6 border-l-4 border-cyan-700/40 pl-5 italic text-gray-700 [&>p:first-child]:mt-0">
                <MarkdownBlocks blocks={b.children} />
              </blockquote>
            );
          case "hr":
            return <hr key={i} className="my-10 border-gray-200" />;
          case "image":
            return (
              <figure key={i} className="mt-8">
                {/* eslint-disable-next-line @next/next/no-img-element -- blog uploads are already resized WebP behind /media */}
                <img src={b.src} alt={b.alt} loading="lazy" decoding="async" className="w-full rounded-2xl bg-gray-100 ring-1 ring-gray-200" />
                {b.alt && <figcaption className="sr-only">{b.alt}</figcaption>}
              </figure>
            );
          case "table":
            return (
              <div key={i} className="mt-6 overflow-x-auto rounded-xl ring-1 ring-gray-200">
                <table className="w-full text-left text-base">
                  <thead className="bg-gray-50 text-sm font-semibold text-gray-900">
                    <tr>
                      {b.head.map((c, n) => (
                        <th key={n} scope="col" className={`px-4 py-3 ${b.align[n] ? ALIGN[b.align[n]!] : ""}`}>
                          <Inlines nodes={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-700">
                    {b.rows.map((r, rn) => (
                      <tr key={rn}>
                        {r.map((c, n) => (
                          <td key={n} className={`px-4 py-3 ${b.align[n] ? ALIGN[b.align[n]!] : ""}`}>
                            <Inlines nodes={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}
