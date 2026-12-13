// src/app/terms/page.tsx — Terms of Service (couples, vendors, guests), including AI-assisted
// messaging. DRAFT for legal review; facts live in src/lib/legal.ts. Accepted at signup as TERMS_VERSION.
import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { LEGAL, LEGAL_LINKS } from "@/lib/legal";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of Service · Knotly",
  description: "The rules for using Knotly as a couple, a wedding vendor or a guest, including how AI-assisted messaging works.",
  alternates: { canonical: `${siteUrl()}/terms` },
};

const C = LEGAL.company;

const sections: LegalSection[] = [
  {
    id: "agreement",
    title: "Agreeing to these Terms",
    body: (
      <>
        <p>
          These Terms of Service (&quot;Terms&quot;) are an agreement between you and {C} (&quot;Knotly,&quot; &quot;we,&quot;
          &quot;us&quot;). They cover {LEGAL.site}, our apps, wedding websites we host, embeddable widgets, and everything we
          offer through them (together, the &quot;Service&quot;).
        </p>
        <p>
          By creating an account, checking the box at sign-up, or using the Service, you agree to these Terms and to our{" "}
          <Link href={LEGAL_LINKS.privacy}>Privacy Policy</Link>. If you use Knotly for a business, you agree on behalf of that
          business and confirm you&apos;re allowed to.
        </p>
        <p>You must be at least 18 years old and able to form a binding contract to create an account.</p>
      </>
    ),
  },
  {
    id: "how-knotly-works",
    title: "How Knotly works",
    body: (
      <>
        <p>
          Knotly is a marketplace and set of planning tools. Couples post their wedding details once; wedding vendors whose
          date, area, category and prices match can send estimates. Couples also get planning tools and optional paid add-ons
          (such as a wedding website, RSVP and registry).
        </p>
        <ul>
          <li>
            <strong>Knotly isn&apos;t a party to your deal.</strong> Any booking, contract or payment is between the couple and
            the vendor. Knotly doesn&apos;t handle payments between couples and vendors, and doesn&apos;t employ, endorse or
            guarantee vendors.
          </li>
          <li>
            <strong>Estimates come from vendors.</strong> Vendors set their own packages and prices. An estimate is the
            vendor&apos;s offer, not Knotly&apos;s.
          </li>
          <li>
            <strong>Badges and scores are information, not a guarantee.</strong> A &quot;Verified&quot; badge means the vendor
            completed the checks described on the vendor&apos;s verification page at the time. Ratings and the Knotly Score are
            based on the data described on the vendor page. Do your own checks before you book.
          </li>
          <li>
            <strong>Matching is rule-based.</strong> Which vendors see a wedding depends on the details the couple gives and
            the vendor&apos;s settings (category, availability, service area and prices), with rotation among vendors that match.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "accounts",
    title: "Your account",
    body: (
      <>
        <ul>
          <li>Give accurate information and keep it up to date. Keep your sign-in details private; you&apos;re responsible for what happens under your account.</li>
          <li>One person or business per account. Don&apos;t create accounts to get around limits, fees or a suspension.</li>
          <li>
            A couple can invite a partner to share their wedding. Both partners can see and change the wedding&apos;s
            details, messages and add-ons.
          </li>
          <li>Tell us right away at {LEGAL.email} if you think someone else is using your account.</li>
        </ul>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI-assisted messaging",
    body: (
      <>
        <p>Knotly uses artificial intelligence (AI) in a few clearly marked places:</p>
        <ul>
          <li>
            <strong>Vendor assistants.</strong> A vendor can turn on an AI assistant (the &quot;Vendor Agent&quot;) that answers
            couples, drafts messages and estimates, and, if the vendor allows it, sends them on the vendor&apos;s behalf. Its
            messages appear under the name the vendor chose, labelled as an AI assistant for that business (for example,
            &quot;Maya · AI assistant for Golden Hour Studio&quot;).
          </li>
          <li>
            <strong>Chat on vendor pages and vendor websites.</strong> The &quot;Talk to…&quot; chat on a vendor&apos;s Knotly
            page, and the vendor&apos;s Website Assistant on their own site, are AI assistants that answer from that
            vendor&apos;s information.
          </li>
          <li>
            <strong>Knotly Help.</strong> Our help assistant answers questions about using Knotly.
          </li>
        </ul>
        <h3>What this means for couples and guests</h3>
        <ul>
          <li>When you message a vendor or chat on a vendor page, your messages may be read and answered by that vendor&apos;s AI assistant, and the vendor can see the conversation.</li>
          <li>An AI assistant will say it&apos;s an AI if you ask. It can make mistakes. Confirm anything important (prices, dates, what&apos;s included) with the vendor in writing before you book.</li>
          <li>AI answers aren&apos;t legal, financial or medical advice. Please don&apos;t share sensitive information (like payment card or government ID numbers) in chats.</li>
        </ul>
        <h3>What this means for vendors</h3>
        <ul>
          <li>
            <strong>You&apos;re responsible for your assistant.</strong> Anything your AI assistant says or sends for you,
            including estimates, prices and availability, is treated as coming from your business. Keep your packages,
            availability, knowledge base and instructions accurate.
          </li>
          <li>
            <strong>You control how much it does.</strong> New vendors start in draft-only mode for their first 14 days,
            where you approve every message. After that you can choose how much it sends on its own, and you can switch it
            back at any time. It hands a conversation to you when it isn&apos;t sure or a question isn&apos;t covered by your
            information.
          </li>
          <li>
            <strong>Your information.</strong> To answer couples, the assistant uses what you give Knotly: your profile,
            packages, availability, FAQs, documents and the public pages of the website you link. You confirm you have the
            right to share that material.
          </li>
          <li>
            <strong>Allowance and charges.</strong> Each month includes the number of AI replies shown on your Account page.
            Replies beyond that, and the Website Assistant plan, are charged as described in &quot;Fees for vendors&quot; below.
          </li>
          <li>Don&apos;t instruct your assistant to mislead couples, pretend to be a person, collect sensitive data, or break these Terms.</li>
        </ul>
        <h3>Providers</h3>
        <p>
          AI features run on models from third-party providers (currently Anthropic and OpenAI). Messages and the vendor
          information needed for a reply are sent to them to produce that reply. See the{" "}
          <Link href={`${LEGAL_LINKS.privacy}#ai`}>Privacy Policy</Link> for details. We may change providers or models.
        </p>
      </>
    ),
  },
  {
    id: "couples",
    title: "For couples",
    body: (
      <>
        <ul>
          <li>
            <strong>Posting your wedding.</strong> When you post, matching vendors see your wedding details (such as date,
            area, guest count, budget and what you need), but not your name, email or phone. Your contact details are shared
            with a vendor when you open their estimate, message them, or send your details through a vendor&apos;s page.
          </li>
          <li>Posting and getting estimates is free for couples.</li>
          <li>
            <strong>Paid add-ons.</strong> Add-ons are paid once per wedding at the price shown at checkout. If you
            haven&apos;t used an add-on, you can ask for a refund within 7 days of buying it.
          </li>
          <li>
            <strong>Guests&apos; information.</strong> If you add guests (names, emails, phone numbers, addresses, meal or
            dietary notes), you confirm you&apos;re allowed to share that information with us to plan your wedding and send
            invitations, RSVPs and updates. Only use it for your wedding.
          </li>
          <li>
            <strong>Wedding websites and photo sharing.</strong> You choose what to publish and whether to add a password.
            Guest photo sharing closes three months after the wedding date. The couple keeps the photos for one year
            after the wedding date, plus 30 days to download them, then they are deleted.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "vendors",
    title: "For vendors",
    body: (
      <>
        <ul>
          <li>Describe your business, packages, prices and availability truthfully, and keep them current. Honor the estimates you send.</li>
          <li>Have and keep any licenses, permits and insurance your work needs, and follow the law, including anti-discrimination, consumer protection and marketing rules.</li>
          <li>
            Couples&apos; contact details are for answering that couple about their wedding. Don&apos;t add them to mailing
            lists, sell them, or contact them for unrelated purposes.
          </li>
          <li>
            Your category can&apos;t be changed by you once it&apos;s set; ask us and we can release it. Leads you received
            under an old category stay visible but read-only.
          </li>
          <li>
            Verification may include a call with our team, a review from a past client and business identity documents.
            Give only true documents. We can decline or remove verification, for example for false information or a closed
            business.
          </li>
          <li>
            You give us permission to show your public profile, packages, portfolio and reviews on Knotly and in search
            engines, and to use your business name and public content to promote Knotly.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "fees",
    title: "Fees for vendors",
    body: (
      <>
        <ul>
          <li>
            <strong>Account balance.</strong> Vendors pay for leads from a prepaid account balance. You add funds through
            Stripe in the amounts shown on your Account page. Unused balance isn&apos;t refundable and has no cash value,
            except where the law requires otherwise.
          </li>
          <li>
            <strong>Lead fee.</strong> When a couple opens and reviews your estimate, or you receive or unlock a lead from
            your Knotly page, a lead fee is taken from your balance. The current fee is shown on your Account page and on our
            pricing pages; the fee in effect when the lead is charged applies.
          </li>
          <li>
            <strong>Spam and credits.</strong> If a lead is spam, report it and we&apos;ll credit the fee back within the
            limits shown in your dashboard. Promotional credits (such as a sign-up or referral credit) have no cash value,
            can&apos;t be transferred, and may expire or be removed if earned by breaking these Terms.
          </li>
          <li>
            <strong>Subscriptions and AI.</strong> Optional plans such as the Website Assistant are billed at the price and
            interval shown when you subscribe, and renew until you cancel. AI replies beyond your monthly allowance are charged
            to your balance at the rate shown on your Account page.
          </li>
          <li>
            <strong>Referrals.</strong> Referral rewards follow the rules shown in your dashboard when the referral is made
            (for example, yearly limits, expiry and the requirement that the new vendor becomes Verified). Self-referrals
            and fake accounts don&apos;t qualify.
          </li>
          <li>Prices exclude taxes; sales tax is added where required. We&apos;ll give notice before raising a fee you&apos;ve already agreed to.</li>
        </ul>
      </>
    ),
  },
  {
    id: "reviews",
    title: "Reviews",
    body: (
      <ul>
        <li>Reviews must be honest and based on a real experience with the vendor.</li>
        <li>Vendors may not write reviews of their own business, pay or reward people for reviews (or for positive ones), or review competitors.</li>
        <li>Star ratings shown in listings count only reviews from clients. We may remove reviews that break these rules or the law.</li>
      </ul>
    ),
  },
  {
    id: "conduct",
    title: "Things you can't do",
    body: (
      <>
        <p>Don&apos;t use Knotly to:</p>
        <ul>
          <li>break the law, infringe someone&apos;s rights, or harass, threaten or discriminate against anyone;</li>
          <li>post false, misleading or fake content, including fake leads, reviews, followers or identities;</li>
          <li>send spam, or contact people outside Knotly to avoid fees for leads you received through Knotly;</li>
          <li>upload malware, probe or overload our systems, scrape the Service, or get around limits and security;</li>
          <li>try to make an AI feature ignore its instructions, reveal other people&apos;s data, or produce harmful content;</li>
          <li>collect other users&apos; personal information except as needed to plan or work on a wedding.</li>
        </ul>
      </>
    ),
  },
  {
    id: "content",
    title: "Your content",
    body: (
      <>
        <p>
          You keep ownership of what you post (photos, text, messages, documents). You give Knotly a worldwide,
          non-exclusive, royalty-free license to host, store, copy, process (including with AI providers as described above),
          display and share that content as needed to run, improve and promote the Service, and as your settings allow. This
          license ends when you delete the content or your account, except for copies others already received, backups kept
          for a limited time, and what we must keep by law.
        </p>
        <p>
          If you believe content on Knotly infringes your copyright, email {LEGAL.email} with the content&apos;s link, proof
          you own the work, and your contact details.
        </p>
      </>
    ),
  },
  {
    id: "third-parties",
    title: "Other services",
    body: (
      <p>
        Knotly works with other services, such as Stripe for payments, Google for sign-in and places, and the AI providers
        above. Their terms apply to your use of them. Links to vendors&apos; websites and social profiles go to sites we
        don&apos;t control.
      </p>
    ),
  },
  {
    id: "ending",
    title: "Suspending or closing accounts",
    body: (
      <ul>
        <li>You can close your account at any time by contacting us.</li>
        <li>
          We may limit, suspend or close an account, remove content, or withhold credits if we reasonably believe these Terms
          or the law were broken, or to protect users or Knotly. Where it&apos;s practical we&apos;ll tell you why.
        </li>
        <li>Sections that by their nature should survive (such as fees owed, content licenses already used, disclaimers and limits of liability) continue after an account ends.</li>
      </ul>
    ),
  },
  {
    id: "disclaimers",
    title: "Disclaimers",
    body: (
      <p className="uppercase">
        The Service is provided &quot;as is&quot; and &quot;as available.&quot; To the fullest extent the law allows, Knotly
        disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose and
        non-infringement. We don&apos;t warrant that the Service will be uninterrupted or error-free, that AI-generated
        content is accurate or complete, or that any vendor, couple or guest will perform as promised.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limit of liability",
    body: (
      <>
        <p className="uppercase">
          To the fullest extent the law allows, Knotly won&apos;t be liable for indirect, incidental, special, consequential
          or punitive damages, or for lost profits, data or goodwill, or for anything a vendor, couple or guest does or fails
          to do. Knotly&apos;s total liability for any claim about the Service is limited to the greater of (a) the amounts
          you paid Knotly in the 12 months before the claim, or (b) US $100.
        </p>
        <p>Some places don&apos;t allow these limits, so they may not all apply to you.</p>
      </>
    ),
  },
  {
    id: "indemnity",
    title: "Indemnity",
    body: (
      <p>
        If you use Knotly for a business, you&apos;ll defend and hold Knotly harmless from claims, losses and costs
        (including reasonable legal fees) arising from your services, your content, what your AI assistant sends for you,
        or your breach of these Terms or the law.
      </p>
    ),
  },
  {
    id: "disputes",
    title: "Disputes and governing law",
    body: (
      <>
        <p>
          Please contact us first at {LEGAL.email}; most concerns can be solved quickly. These Terms are governed by the laws
          of the State of {LEGAL.state} and applicable US federal law, without regard to conflict-of-law rules.
        </p>
        <p>
          Any dispute will be decided in the state or federal courts located in {LEGAL.county}, {LEGAL.state}, and you and
          Knotly agree to those courts&apos; jurisdiction. Either of us may bring a claim in small claims court instead if it
          qualifies.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to these Terms",
    body: (
      <p>
        We may update these Terms as Knotly changes. If a change is significant, we&apos;ll tell you by email or in the app
        before it takes effect, and may ask you to accept the new version. The date at the top shows when they last
        changed. Continuing to use Knotly after a change takes effect means you accept it.
      </p>
    ),
  },
  {
    id: "general",
    title: "General",
    body: (
      <p>
        These Terms and the Privacy Policy are the whole agreement between you and Knotly about the Service. If part of them
        can&apos;t be enforced, the rest still applies. Our not enforcing a term isn&apos;t a waiver. You may not transfer
        these Terms without our consent; we may transfer them as part of a merger, sale or reorganization. Contact us at{" "}
        {LEGAL.email}.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These Terms explain how Knotly works for couples, wedding vendors and guests, what you can expect from us, and what
          we expect from you, including how our AI assistants are used in messaging.
        </p>
      }
      summary={[
        "Knotly connects couples and vendors. Bookings, contracts and payments are between the couple and the vendor.",
        "Vendors can use an AI assistant that answers couples for them. It's labelled as AI, and the vendor is responsible for what it sends.",
        "AI can make mistakes: confirm prices, dates and what's included with the vendor before you book.",
        "Posting a wedding is free. Vendors pay a lead fee from a prepaid balance when a couple opens their estimate; unused balance isn't refundable.",
        "Be honest: no fake reviews, fake leads or misleading profiles.",
      ]}
      sections={sections}
      other={{ href: LEGAL_LINKS.privacy, label: "Privacy Policy" }}
    />
  );
}
