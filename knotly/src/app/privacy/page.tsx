// src/app/privacy/page.tsx — Privacy Policy, including how AI features process data. DRAFT for legal
// review; facts live in src/lib/legal.ts. Keep the provider list and cookies in step with the code.
import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { LEGAL, LEGAL_LINKS } from "@/lib/legal";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy · Knotly",
  description: "What Knotly collects, how it's used (including by AI features), who it's shared with, and your choices.",
  alternates: { canonical: `${siteUrl()}/privacy` },
};

const C = LEGAL.company;

const PROVIDERS: [string, string][] = [
  ["Supabase", "Database, sign-in and file storage"],
  ["Vercel", "Website hosting and, when used, the AI gateway that routes AI requests"],
  ["Cloudflare", "Photo and file storage (R2) and bot protection (Turnstile)"],
  ["Anthropic", "AI models (Claude) for the vendor assistants, chats and Knotly Help"],
  ["OpenAI", "Text embeddings that help AI assistants search a vendor's information"],
  ["Google", "Sign in with Google, and place search for venues and cities"],
  ["Stripe", "Payments and taxes for vendor balances, plans and couple add-ons"],
  ["Resend", "Sending email"],
  ["Twilio (through Supabase)", "Sending sign-in codes by text message, where offered"],
  ["Help Scout", "Our support inbox"],
];

const sections: LegalSection[] = [
  {
    id: "scope",
    title: "Who we are and what this covers",
    body: (
      <p>
        {C} (&quot;Knotly,&quot; &quot;we&quot;) runs {LEGAL.site}, a wedding marketplace and planning service in the United
        States. This policy explains how we handle personal information of couples, vendors, wedding guests and visitors
        when they use our website, wedding websites we host, vendor chat widgets and related services. It&apos;s part of our{" "}
        <Link href={LEGAL_LINKS.terms}>Terms of Service</Link>.
      </p>
    ),
  },
  {
    id: "collect",
    title: "Information we collect",
    body: (
      <>
        <h3>You give us</h3>
        <ul>
          <li><strong>Account details:</strong> name, email, phone number, password (stored by our sign-in provider, never readable by us), role (couple or vendor), and your profile photo. If you sign in with Google, we get your name, email and profile photo from Google.</li>
          <li><strong>Wedding details (couples):</strong> partner names, date, venue or area, guest count, budget, the vendors you need, style notes, and planning data such as tasks, timeline, budget lines and documents.</li>
          <li><strong>Guest information (added by couples, or by guests on an RSVP):</strong> guest names, emails, phone numbers, mailing addresses, RSVP answers, meal choices and dietary notes, and photos guests share.</li>
          <li><strong>Business details (vendors):</strong> business name, category, home city and service area, packages and prices, availability, portfolio photos and videos, social links, knowledge-base material (FAQs, documents, your website address), and AI assistant settings.</li>
          <li><strong>Verification (vendors):</strong> legal business name, business address, documents you upload (kept in private storage), and notes from your call with our team. For an EIN we keep only the last 4 digits and a one-way code used to prevent duplicate accounts, not the full number.</li>
          <li><strong>Messages and chats:</strong> messages between couples and vendors, chats with vendor assistants on vendor pages and websites, Help chats, contact cards (name, email, phone, wedding date and need), and messages sent through our contact page.</li>
          <li><strong>Reviews</strong> you write, and review requests vendors send.</li>
          <li><strong>Payments:</strong> Stripe processes card payments. We receive the amount, status, card brand and last 4 digits, never the full card number.</li>
        </ul>
        <h3>We collect automatically</h3>
        <ul>
          <li><strong>Usage and device data:</strong> pages and features used, approximate time, browser and device type, and error logs, through our hosting provider.</li>
          <li><strong>IP address:</strong> used for security, abuse limits and bot protection. For chat and contact limits we store a one-way code made from it, not the address itself.</li>
          <li><strong>Cookies:</strong> see &quot;Cookies&quot; below.</li>
          <li><strong>AI usage records:</strong> which AI feature ran, the model, token counts and cost, so we can bill allowances and keep costs in check.</li>
        </ul>
        <h3>From others</h3>
        <ul>
          <li>Your partner or a co-planner who adds details to your shared wedding.</li>
          <li>Public pages of a vendor&apos;s own website, when the vendor asks us to read it for their knowledge base.</li>
          <li>Google place details (name, address, location) for venues and cities you pick, and a vendor&apos;s public Google rating where the vendor links their profile.</li>
        </ul>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use information",
    body: (
      <ul>
        <li>To run Knotly: create accounts, match weddings with vendors (by category, date, area, service distance and price), deliver estimates and messages, host wedding websites, RSVPs and registries, and send the emails and texts you need.</li>
        <li>To power AI features you or a vendor turn on (see &quot;AI features&quot; below).</li>
        <li>To bill vendors and couples, apply credits and referrals, and handle taxes.</li>
        <li>To verify vendors and show badges, ratings and the Knotly Score.</li>
        <li>To keep Knotly safe: prevent spam, fake leads and reviews, fraud and abuse, and enforce our Terms.</li>
        <li>To support you and to send service updates. Occasional tips or reminders (for example, finishing your vendor profile) include an unsubscribe link.</li>
        <li>To understand and improve the Service, and to meet legal obligations.</li>
      </ul>
    ),
  },
  {
    id: "ai",
    title: "AI features",
    body: (
      <>
        <p>Here&apos;s how information flows through our AI features:</p>
        <ul>
          <li>
            <strong>Vendor assistants</strong> read a couple&apos;s message, the wedding details shared with that vendor, the
            conversation so far, and the vendor&apos;s own information (profile, packages, availability, knowledge base and
            instructions) to draft or send a reply. The vendor can see these conversations.
          </li>
          <li>
            <strong>Chats on vendor pages and vendor websites</strong> send what you type to the AI model, with that
            vendor&apos;s information, to answer you. The vendor receives the conversation and any contact details you choose
            to share.
          </li>
          <li><strong>Knotly Help</strong> sends your question and recent messages in that chat to the AI model.</li>
          <li>
            <strong>Knowledge search:</strong> a vendor&apos;s FAQs, documents and website pages are turned into
            &quot;embeddings&quot; (numeric representations) so the assistant can find the right answer. These are stored
            with the vendor&apos;s account.
          </li>
        </ul>
        <p>
          We send this information to our AI providers (currently Anthropic and OpenAI, sometimes through Vercel&apos;s AI
          gateway) only to produce the reply. Under the terms we use with these providers, they don&apos;t use it to train
          their models. Providers may keep requests for a limited time for safety and abuse monitoring under their own
          policies.
        </p>
        <p>
          We store AI replies with the conversation, and records of AI use for billing. AI isn&apos;t used to make decisions
          about you that have legal or similarly significant effects. Matching and pricing follow rules, and vendors stay in
          control of their assistant. Please don&apos;t share sensitive information (such as ID numbers, card numbers or
          health details) in chats.
        </p>
      </>
    ),
  },
  {
    id: "share",
    title: "How information is shared",
    body: (
      <>
        <p><strong>We don&apos;t sell your personal information, and we don&apos;t share it for targeted advertising.</strong> We share it:</p>
        <ul>
          <li>
            <strong>Between couples and vendors, as the Service works:</strong> matching vendors see wedding details without
            your contact details. When you open a vendor&apos;s estimate, message them, or send your details through their
            page or chat, that vendor gets your name and contact details and your conversation. Vendors&apos; business details
            and contact information are shown to couples.
          </li>
          <li><strong>With your partner or co-planner</strong> on a shared wedding.</li>
          <li>
            <strong>Publicly, when you choose:</strong> vendor profiles, portfolios and reviews are public and may appear in
            search engines. A couple&apos;s wedding website is visible to anyone with the link (and password, if set).
          </li>
          <li><strong>With service providers</strong> who process it for us under contract (listed below).</li>
          <li>
            <strong>For legal reasons and safety:</strong> to follow the law or a valid legal request, enforce our Terms, or
            protect people&apos;s rights, property or safety.
          </li>
          <li><strong>In a business transfer,</strong> such as a merger or sale, under this policy&apos;s protections.</li>
        </ul>
      </>
    ),
  },
  {
    id: "providers",
    title: "Service providers we use",
    body: (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 text-gray-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Provider</th>
              <th className="py-2 font-medium">What they do for us</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {PROVIDERS.map(([p, what]) => (
              <tr key={p}>
                <td className="py-2 pr-4 font-medium text-gray-900">{p}</td>
                <td className="py-2">{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <>
        <p>We only use cookies that Knotly needs to work. We don&apos;t use advertising or cross-site tracking cookies.</p>
        <ul>
          <li><strong>Sign-in:</strong> keeps you signed in, including as a guest before you create an account.</li>
          <li><strong>Security:</strong> protects Google sign-in from forgery.</li>
          <li><strong>Referrals:</strong> remembers a vendor referral code you arrived with (knotly_ref), so the right vendor gets credit.</li>
          <li><strong>Chats:</strong> remembers your conversation on a vendor&apos;s page or website.</li>
          <li><strong>Wedding websites:</strong> remembers that you entered a site&apos;s password.</li>
        </ul>
        <p>You can block cookies in your browser, but signing in and some features won&apos;t work.</p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep information",
    body: (
      <ul>
        <li>Account, wedding and business information: while your account is open, then deleted or anonymized within 90 days of closing, except as below.</li>
        <li>Guest photos: guests can share and view them until three months after the wedding date. The couple keeps them until one year after the wedding date plus 30 days to download, then they are deleted.</li>
        <li>Messages and chats: kept so both sides have a record. When you close your account, your copy is deleted; the other party&apos;s copy can stay as part of their records.</li>
        <li>Billing, tax and verification records: as long as tax, accounting and other laws require.</li>
        <li>Security logs and backups: for a limited time, then overwritten.</li>
      </ul>
    ),
  },
  {
    id: "choices",
    title: "Your choices and rights",
    body: (
      <>
        <ul>
          <li>You can see and update most of your information in your dashboard and settings.</li>
          <li>Unsubscribe from tips and reminder emails with the link in each one. You&apos;ll still get emails needed for your account (like messages and receipts).</li>
          <li>Vendors can turn their AI assistant&apos;s automatic sending off, or switch to approving every draft, at any time.</li>
          <li>
            You can ask us to give you a copy of your information, correct it, or delete it by emailing {LEGAL.email}. We&apos;ll
            verify it&apos;s you and answer within 30 days (or the time your state&apos;s law sets). Depending on where you
            live, you may have additional rights, including to appeal our decision; reply to our answer to appeal. We won&apos;t
            treat you differently for using these rights.
          </li>
          <li>
            Wedding guests: to change or remove information a couple added about you, contact the couple, or email us and
            we&apos;ll help.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        We protect information with encryption in transit, access controls (each account can reach only its own data), private
        storage with short-lived links for documents, and limits that block abuse. No system is perfectly secure; if
        something happens that affects your information, we&apos;ll tell you as the law requires.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        Knotly accounts are for adults 18 and over. The Service isn&apos;t directed to children under 13, and we don&apos;t
        knowingly collect their information, except a guest&apos;s name that a couple adds to a guest list. If you think a
        child has given us information, email {LEGAL.email} and we&apos;ll delete it.
      </p>
    ),
  },
  {
    id: "us",
    title: "Where information is processed",
    body: (
      <p>
        Knotly is based in the United States and serves US weddings. Information is stored and processed in the United States
        by us and our providers.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        If we make significant changes, we&apos;ll tell you by email or in the app before they take effect. The date at the
        top shows when this policy last changed.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        Email <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a> or use our <Link href="/contact">contact page</Link>. {C},{" "}
        {LEGAL.state}, United States.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={<p>This policy explains what information Knotly collects, how we use it (including in AI features), who sees it, and the choices you have.</p>}
      summary={[
        "We collect what you give us to plan a wedding or run a wedding business, plus basic usage and security data.",
        "Vendors see your wedding details when you post, and your contact details only once you open their estimate or reach out.",
        "AI assistants process messages to reply. Our AI providers don't use your content to train their models.",
        "We don't sell your information or use advertising cookies.",
        `Ask us any time to see, correct or delete your information: ${LEGAL.email}.`,
      ]}
      sections={sections}
      other={{ href: LEGAL_LINKS.terms, label: "Terms of Service" }}
    />
  );
}
