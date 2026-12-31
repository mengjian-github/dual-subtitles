"use client";
// Loads the owner's analytics tags from lib/site-config.json (key analyticsTags) on the production build only.
// Renders nothing: the tags are appended to document.head once, in the order the vendor bootstraps require.
import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

type AnalyticsTagsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

function appendScript(src: string, attrs: Record<string, string>, defer: boolean): void {
  const el = document.createElement("script");
  el.src = src;
  if (defer) el.defer = true;
  else el.async = true;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.head.appendChild(el);
}

export function AnalyticsTags(): null {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const w = window as any;
    if (w.__ssAnalyticsLoaded) return;
    w.__ssAnalyticsLoaded = true;
    const tags = ((siteConfig as any).analyticsTags || {}) as AnalyticsTagsConfig;
    if (tags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(
        `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`,
        {},
        false
      );
    }
    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript(
        `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`,
        {},
        false
      );
    }
    if (tags.clarity) {
      w.clarity =
        w.clarity ||
        function () {
          (w.clarity.q = w.clarity.q || []).push(arguments);
        };
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`, {}, false);
    }
    if (tags.cloudflare) {
      appendScript(
        "https://static.cloudflareinsights.com/beacon.min.js",
        { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) },
        false
      );
    }
    const plausible = tags.plausible;
    if (plausible && typeof plausible.src === "string" && plausible.src && plausible.domain) {
      let secure = false;
      try {
        secure = new URL(plausible.src).protocol === "https:";
      } catch {
        secure = false;
      }
      if (secure) appendScript(plausible.src, { "data-domain": plausible.domain }, true);
    }
  }, []);
  return null;
}
