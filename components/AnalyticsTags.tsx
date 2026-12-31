"use client";
// Loads the site's analytics tags (GA4, Clarity, GTM, Cloudflare, Plausible)
// from lib/site-config.json on production builds only. Renders nothing.
import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

type AnalyticsTagsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as unknown as { analyticsTags?: AnalyticsTagsConfig }).analyticsTags;
    if (!tags || typeof tags !== "object") return;

    const w = window as unknown as Record<string, any>;
    const head = document.head;

    const alreadyLoaded = (src: string) =>
      Array.from(head.querySelectorAll("script")).some(
        (el) => el.getAttribute("src") === src || el.src === src
      );

    const appendScript = (src: string, attrs: Record<string, string> = {}) => {
      if (!src || alreadyLoaded(src)) return;
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value);
      head.appendChild(script);
    };

    const ga4 = typeof tags.ga4 === "string" ? tags.ga4.trim() : "";
    if (ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
    }

    const clarity = typeof tags.clarity === "string" ? tags.clarity.trim() : "";
    if (clarity) {
      w.clarity =
        w.clarity ||
        function () {
          (w.clarity.q = w.clarity.q || []).push(arguments);
        };
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`);
    }

    const gtm = typeof tags.gtm === "string" ? tags.gtm.trim() : "";
    if (gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
    }

    const cloudflare = typeof tags.cloudflare === "string" ? tags.cloudflare.trim() : "";
    if (cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }

    const plausibleSrc = typeof tags.plausible?.src === "string" ? tags.plausible.src.trim() : "";
    const plausibleDomain =
      typeof tags.plausible?.domain === "string" ? tags.plausible.domain.trim() : "";
    if (plausibleSrc && plausibleDomain) {
      let valid = false;
      try {
        valid = new URL(plausibleSrc).protocol === "https:";
      } catch {
        valid = false;
      }
      if (valid) appendScript(plausibleSrc, { "data-domain": plausibleDomain });
    }
  }, []);

  return null;
}
