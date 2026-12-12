// src/components/vendor/LeadBoard.tsx — every lead the vendor has received, filterable by stage
// (docs/specs/lead-contact-reveal-spec.md). New: the wedding only. Prospect: the couple opened the
// estimate, so their name, phone and email show for follow-up.
"use client";
import { useState } from "react";
import Link from "next/link";
import { panelClasses, buttonClasses, chipClasses } from "@/components/ui/fields";
import { formatWeddingDate, telHref, type LeadBoardRow, type LeadStage } from "@/lib/lead-board";

type Filter = "all" | LeadStage;

const STAGE_LABEL: Record<LeadStage, string> = { new: "New", prospect: "Prospect" };

export default function LeadBoard({ leads }: { leads: LeadBoardRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = {
    all: leads.length,
    new: leads.filter((l) => l.stage === "new").length,
    prospect: leads.filter((l) => l.stage === "prospect").length,
  };
  const shown = filter === "all" ? leads : leads.filter((l) => l.stage === filter);

  return (
    <section className="mt-10" aria-labelledby="all-leads">
      <h2 id="all-leads" className="text-lg font-semibold">
        All leads ({leads.length})
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Every couple who reached you. Contact details appear once a couple opens your estimate.
      </p>

      <div role="tablist" aria-label="Filter leads" className="mt-3 flex flex-wrap gap-2">
        {(["all", "new", "prospect"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={chipClasses(filter === f)}
          >
            {f === "all" ? "All" : STAGE_LABEL[f]} ({counts[f]})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className={`${panelClasses} mt-3 p-6 text-sm text-gray-600`}>
          {leads.length === 0
            ? "No leads yet. Couples who post a wedding in your category show up here."
            : filter === "prospect"
              ? "No prospects yet. When a couple opens your estimate, they move here with their contact details."
              : "No new leads right now."}
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {shown.map((l) => (
            <LeadRow key={l.threadId} lead={l} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LeadRow({ lead }: { lead: LeadBoardRow }) {
  const date = formatWeddingDate(lead.weddingDate);
  const prospect = lead.stage === "prospect" && lead.contact;
  return (
    <li className={`${panelClasses} flex flex-wrap items-start justify-between gap-3 p-4 text-sm`}>
      <div className="min-w-0 max-w-2xl">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-gray-900">{lead.coupleNames || "A couple"}</p>
          <StageBadge stage={lead.stage} />
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-gray-700">
          <dt className="text-gray-500">Date</dt>
          <dd>{date ?? "Not set yet"}</dd>
          <dt className="text-gray-500">Location</dt>
          <dd>{lead.location ?? "Not set yet"}</dd>
          <dt className="text-gray-500">Venue</dt>
          <dd>{lead.venue ?? "Not chosen yet"}</dd>
          {prospect && (
            <>
              {lead.contact!.name && (
                <>
                  <dt className="text-gray-500">Contact</dt>
                  <dd>{lead.contact!.name}</dd>
                </>
              )}
              <dt className="text-gray-500">Phone</dt>
              <dd>
                {lead.contact!.phone ? (
                  <a className="text-cyan-700 underline" href={telHref(lead.contact!.phone)}>
                    {lead.contact!.phone}
                  </a>
                ) : (
                  <span className="text-gray-500">Not shared</span>
                )}
              </dd>
              <dt className="text-gray-500">Email</dt>
              <dd className="break-all">
                {lead.contact!.email ? (
                  <a className="text-cyan-700 underline" href={`mailto:${lead.contact!.email}`}>
                    {lead.contact!.email}
                  </a>
                ) : (
                  <span className="text-gray-500">Not shared</span>
                )}
              </dd>
            </>
          )}
        </dl>
        {!prospect && (
          <p className="mt-2 text-xs text-gray-500">🔒 Phone and email unlock when they open your estimate.</p>
        )}
        {prospect && lead.revealedAt && (
          <p className="mt-2 text-xs text-gray-500">
            Opened your estimate {new Date(lead.revealedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
          </p>
        )}
      </div>
      <Link href={`/inbox/${lead.threadId}`} className={buttonClasses(prospect ? "primary" : "outline", "sm")}>
        {prospect ? "Message" : "View"}
      </Link>
    </li>
  );
}

function StageBadge({ stage }: { stage: LeadStage }) {
  return stage === "prospect" ? (
    <span className="rounded-full bg-[#F0C13F]/30 px-2 py-0.5 text-xs font-semibold text-amber-900">Prospect</span>
  ) : (
    <span className="rounded-full bg-[#5037C3]/10 px-2 py-0.5 text-xs font-semibold text-[#5037C3]">New</span>
  );
}
