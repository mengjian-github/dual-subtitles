"use client";

import { useState } from "react";
import type { NativePageProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContentTable, FaqList, SectionBlock, type ContentSection, type FaqItem } from "./SectionBody";
import { renderRich } from "./rich";

type Period = "monthly" | "yearly";

type PaidPlan = {
  id: string;
  name: string;
  monthlyPrice: string;
  monthlyWas?: string;
  monthlySub: string;
  yearlyPrice: string;
  yearlySub: string;
  yearlySave?: string;
  monthlyTier: string;
  yearlyTier: string;
  monthlyOffer: string;
  yearlyOffer: string;
  features: string[];
  featured?: boolean;
};

const FREE_FEATURES = [
  "Merge two SRT or VTT files into bilingual subtitles",
  "Preview on your own video",
  "Translate on your device",
  "One file per run, no sign-in",
];

const PAID_PLANS: PaidPlan[] = [
  {
    id: "pro",
    name: "Pro",
    monthlyPrice: "$2",
    monthlyWas: "$9",
    monthlySub: "first month, then $9/month",
    yearlyPrice: "$7.50",
    yearlySub: "per month, billed $90 yearly",
    yearlySave: "Save 17%",
    monthlyTier: "pro",
    yearlyTier: "pro-annual",
    monthlyOffer: "pro-intro",
    yearlyOffer: "pro-annual",
    features: [
      "80 cloud-translated subtitle files a month",
      "Up to 300 cues per file",
      "ASS export and batch processing",
    ],
    featured: true,
  },
  {
    id: "studio",
    name: "Studio",
    monthlyPrice: "$19",
    monthlySub: "per month",
    yearlyPrice: "$15.83",
    yearlySub: "per month, billed $190 yearly",
    yearlySave: "Save 17%",
    monthlyTier: "studio",
    yearlyTier: "studio-annual",
    monthlyOffer: "studio",
    yearlyOffer: "studio-annual",
    features: [
      "250 cloud-translated subtitle files a month",
      "ASS export and batch processing",
      "For a channel, course or season",
    ],
  },
];

type PricingContent = {
  h1?: string;
  heroText?: string;
  sections?: unknown[];
  faq?: unknown[];
};

export function PricingPage({ route, content, config }: NativePageProps) {
  const c = content as unknown as PricingContent;
  const strings = uiStringsFor(
    (config as unknown as { language?: string }).language || "en",
  );
  const [period, setPeriod] = useState<Period>("monthly");
  const sections = (Array.isArray(c.sections) ? c.sections : []) as ContentSection[];
  const faq = (Array.isArray(c.faq) ? c.faq : []) as FaqItem[];
  const h1 = c.h1 || "Dual Subtitles pricing";
  const path = (route as unknown as { path?: string })?.path || "/pricing/";

  const freeCard = (
    <article className="ds-plan" key="free" data-plan="free">
      <h2>Free</h2>
      <div className="ds-price">
        <strong>$0</strong>
        <span>forever</span>
      </div>
      <p className="ds-plan-terms">Free forever, in your browser. No sign-in needed.</p>
      <ul>
        {FREE_FEATURES.map((feature) => (
          <li key={feature}>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <div className="ds-plan-cta">
        <a className="ss-primary" href="/#tool">
          Open the tool
        </a>
        <p className="ds-plan-note">No account, no card.</p>
      </div>
    </article>
  );

  const renderSet = (setPeriod: Period) => {
    const isMonthly = setPeriod === "monthly";
    return (
      <div
        key={setPeriod}
        className={`ds-plan-set ds-plan-set-${setPeriod}`}
        data-period={setPeriod}
        hidden={period !== setPeriod}
      >
        {PAID_PLANS.map((plan) => {
          const price = isMonthly ? plan.monthlyPrice : plan.yearlyPrice;
          const was = isMonthly ? plan.monthlyWas : undefined;
          const sub = isMonthly ? plan.monthlySub : plan.yearlySub;
          const save = isMonthly ? undefined : plan.yearlySave;
          const tier = isMonthly ? plan.monthlyTier : plan.yearlyTier;
          const offer = isMonthly ? plan.monthlyOffer : plan.yearlyOffer;
          const ctaLabel =
            plan.id === "pro"
              ? isMonthly
                ? "Start Pro for $2"
                : "Get Pro yearly"
              : isMonthly
                ? "Get Studio"
                : "Get Studio yearly";
          return (
            <article
              key={plan.id}
              className="ds-plan"
              data-plan={plan.id}
              data-recommended={plan.featured ? "true" : undefined}
            >
              <h2>
                {plan.name}
                {plan.featured ? <span className="ds-badge">Recommended</span> : null}
              </h2>
              <div className="ds-price">
                <strong>{price}</strong>
                {was ? (
                  <span className="ds-plan-was">
                    <s>{was}</s>
                  </span>
                ) : null}
                <span>{isMonthly ? "/month" : "per month"}</span>
                {save ? <span className="ds-plan-save">{save}</span> : null}
              </div>
              <p className="ds-plan-terms">{sub}</p>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="ds-plan-cta">
                <a
                  className="ss-primary"
                  href={`/api/pay/checkout?plan=${encodeURIComponent(tier)}${offer === "pro-intro" ? `&offer=${encodeURIComponent(offer)}` : ""}`}
                  data-shipsite-checkout
                  data-product={tier}
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer={offer}
                  data-offer={offer}
                >
                  {ctaLabel}
                </a>
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <a className="ss-skip" href="#main">
        {strings.skip}
      </a>
      <SiteHeader config={config} currentPath={path} strings={strings} />
      <main id="main">
        <section className="ds-pricing-head">
          <h1>{h1}</h1>
          {c.heroText ? <p>{renderRich(c.heroText)}</p> : null}
          <div className="ds-toggle" role="group" aria-label="Billing period">
            <button
              type="button"
              aria-pressed={period === "monthly"}
              onClick={() => setPeriod("monthly")}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={period === "yearly"}
              onClick={() => setPeriod("yearly")}
            >
              Yearly
            </button>
          </div>
        </section>

        {sections.map((section) => {
          if (section.id === "plans") {
            return (
              <section
                key={section.id}
                id="plans"
                aria-labelledby="plans-title"
              >
                {section.title ? (
                  <h2 id="plans-title" className="ds-visually-plain">
                    {section.title}
                  </h2>
                ) : null}
                {section.body ? (
                  <p className="ds-pricing-head ds-plans-lede">{renderRich(section.body)}</p>
                ) : null}
                <div className="ds-plans">
                  {freeCard}
                  {renderSet("monthly")}
                  {renderSet("yearly")}
                </div>
                {section.items ? (
                  <div className="ds-compare">
                    <SectionBlock section={{ ...section, title: undefined, body: undefined, items: section.items }} strings={strings} />
                  </div>
                ) : null}
              </section>
            );
          }
          if (section.id === "faq") {
            return (
              <section key={section.id} id="faq" className="ds-compare" aria-labelledby="faq-title">
                {section.title ? <h2 id="faq-title">{section.title}</h2> : null}
                <FaqList items={faq} />
              </section>
            );
          }
          return (
            <div key={section.id} className="ds-compare">
              <SectionBlock section={section} strings={strings}>
                {section.table ? <ContentTable table={section.table} /> : null}
              </SectionBlock>
            </div>
          );
        })}

        <div className="ds-pricing-head">
          <a className="ss-secondary" href="/api/pay/portal" data-shipsite-billing-portal>
            Manage subscription
          </a>
          <p className="ds-plan-note">
            Sign in with the email you paid with to open the billing portal and cancel the next charge.
          </p>
        </div>

        <div className="ds-pricing-head">
          <a className="ds-back" href="/api/pay/restore" data-shipsite-restore-purchase>
            Restore a guest purchase
          </a>
          <p className="ds-plan-note">
            Bought without an account? Sign in with the email you used at checkout and this moves that plan to your account.
          </p>
        </div>

        <div className="ds-pricing-head">
          <a className="ds-back" href="/#tool">
            {strings.backToTool}
          </a>
        </div>
      </main>
      <SiteFooter config={config} strings={strings} />
    </>
  );
}

export default PricingPage;
