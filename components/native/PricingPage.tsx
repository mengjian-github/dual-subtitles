"use client";

import { useState } from "react";
import type { NativePageProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContentSections } from "./SectionBody";
import { renderRich } from "./rich";

type Period = "monthly" | "yearly";

type Plan = {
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

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthlyPrice: "$0",
    monthlySub: "Free forever, in your browser",
    yearlyPrice: "$0",
    yearlySub: "Free forever, in your browser",
    monthlyTier: "",
    yearlyTier: "",
    monthlyOffer: "",
    yearlyOffer: "",
    features: [
      "Merge two SRT or VTT files into bilingual subtitles",
      "Preview on your own video",
      "Translate on your device",
      "One file per run, no sign-in",
    ],
  },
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
      "Same editor, preview and export as Free",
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
      "Up to 300 cues per file",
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
  const sections = (Array.isArray(c.sections) ? c.sections : []) as {
    id?: string;
    title?: string;
    body?: string;
  }[];
  const rest = sections.filter((s) => s.id !== "plans" && s.id !== "faq");
  const faqSection = sections.filter((s) => s.id === "faq");
  const plansSection = sections.find((s) => s.id === "plans");
  const h1 = c.h1 || "Dual Subtitles pricing";
  const path = (route as unknown as { path?: string })?.path || "/pricing/";

  return (
    <>
      <a className="ss-skip" href="#main">
        {strings.skip}
      </a>
      <SiteHeader config={config} currentPath={path} strings={strings} />
      <main id="main" className="ds-pricing">
        <section className="ds-wrap ds-page-head">
          <h1>{h1}</h1>
          {c.heroText ? <p className="ds-lede">{renderRich(c.heroText)}</p> : null}
        </section>

        <section className="ds-wrap" id="plans" aria-labelledby="plans-title">
          <div className="ds-billing-row">
            <h2 id="plans-title">{plansSection?.title || "Plans"}</h2>
            <div className="ds-toggle" role="group" aria-label="Billing period">
              <button
                type="button"
                className={`ds-toggle-btn${period === "monthly" ? " is-active" : ""}`}
                aria-pressed={period === "monthly"}
                onClick={() => setPeriod("monthly")}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`ds-toggle-btn${period === "yearly" ? " is-active" : ""}`}
                aria-pressed={period === "yearly"}
                onClick={() => setPeriod("yearly")}
              >
                Yearly
              </button>
            </div>
          </div>
          {plansSection?.body ? (
            <p className="ds-lede ds-plans-lede">{renderRich(plansSection.body)}</p>
          ) : null}
          <div className="ds-plan-sets" data-period={period}>
            {(["monthly", "yearly"] as Period[]).map((setPeriod) => (
              <div
                key={setPeriod}
                className={`ds-plan-grid ds-plan-set ds-set-${setPeriod}`}
                hidden={period !== setPeriod}
              >
                {PLANS.map((plan) => {
                  const isMonthly = setPeriod === "monthly";
                  const price = isMonthly ? plan.monthlyPrice : plan.yearlyPrice;
                  const was = isMonthly ? plan.monthlyWas : undefined;
                  const sub = isMonthly ? plan.monthlySub : plan.yearlySub;
                  const save = isMonthly ? undefined : plan.yearlySave;
                  const tier = isMonthly ? plan.monthlyTier : plan.yearlyTier;
                  const offer = isMonthly ? plan.monthlyOffer : plan.yearlyOffer;
                  return (
                    <article
                      key={plan.id}
                      className={`ds-plan-card${plan.featured ? " is-featured" : ""}`}
                      data-plan={plan.id}
                    >
                      <div className="ds-plan-head">
                        <h3>{plan.name}</h3>
                        {plan.featured ? <span className="ds-plan-badge">Recommended</span> : null}
                      </div>
                      <p className="ds-plan-price">
                        <span className="ds-plan-amount">{price}</span>
                        {was ? (
                          <>
                            <span className="ds-plan-was">{was}</span>
                            <span className="ds-plan-save">first month</span>
                          </>
                        ) : null}
                        {save ? <span className="ds-plan-save">{save}</span> : null}
                      </p>
                      <p className="ds-plan-sub">{sub}</p>
                      <ul className="ds-plan-features">
                        {plan.features.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                      {tier ? (
                        <a
                          className="ds-btn ds-btn-primary ds-plan-cta"
                          href={`/api/pay/checkout?plan=${encodeURIComponent(tier)}`}
                          data-shipsite-checkout
                          data-product={tier}
                          data-shipsite-cta
                          data-shipsite-moment="page"
                          data-shipsite-offer={offer}
                        >
                          {plan.id === "pro"
                            ? isMonthly
                              ? "Start Pro for $2"
                              : "Get Pro yearly"
                            : isMonthly
                              ? "Get Studio"
                              : "Get Studio yearly"}
                        </a>
                      ) : (
                        <a className="ds-btn ds-btn-quiet ds-plan-cta" href="/#tool">
                          Open the tool
                        </a>
                      )}
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        </section>

        <div className="ds-wrap">
          <ContentSections content={{ sections: rest, faq: c.faq }} strings={strings} />
          <ContentSections content={{ sections: faqSection, faq: c.faq }} strings={strings} />
        </div>
        <div className="ds-wrap ds-back-row">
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
