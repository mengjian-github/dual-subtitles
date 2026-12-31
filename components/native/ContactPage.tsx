"use client";

import React, { useState } from "react";
import type { PageContent } from "@/lib/content";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderParagraphs, renderRich, renderSectionItems } from "./rich";

type AnySection = {
  id: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
};

type AnyContent = {
  h1?: string;
  title?: string;
  heroText?: string;
  sections?: AnySection[];
};

export function ContactPage({ route, content, config }: { route: { path: string }; content: PageContent; config: SiteConfig }) {
  const strings = uiStringsFor("en");
  const c = content as unknown as AnyContent;
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const payload = {
      name: String(fd.get("name") || ""),
      email: String(fd.get("email") || ""),
      message: String(fd.get("message") || ""),
    };
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setStatus(strings.contactSent ?? "Thanks — your message was received.");
        form.reset();
      } else {
        setStatus(strings.contactError ?? "Your message could not be sent. Please try again.");
      }
    } catch {
      setStatus(strings.contactError ?? "Your message could not be sent. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <a className="ss-skip" href="#main">
        {strings.skip}
      </a>
      <SiteHeader config={config} currentPath={route.path} strings={strings} />
      <main id="main">
        <div className="ds-wrap ds-contact">
          <header className="ds-page-head">
            <h1 className="ds-h1">{c.h1 || c.title}</h1>
            {c.heroText ? <p className="ds-lede">{renderRich(c.heroText)}</p> : null}
          </header>
          <form className="ds-contact-form" data-shipsite-contact onSubmit={onSubmit}>
            <div className="ds-field">
              <label htmlFor="contact-name">{strings.contactName ?? "Your name"}</label>
              <input id="contact-name" name="name" type="text" autoComplete="name" />
            </div>
            <div className="ds-field">
              <label htmlFor="contact-email">{strings.contactEmail ?? "Your email"}</label>
              <input id="contact-email" name="email" type="email" required autoComplete="email" />
            </div>
            <div className="ds-field">
              <label htmlFor="contact-message">{strings.contactMessage ?? "Message"}</label>
              <textarea id="contact-message" name="message" rows={6} required />
            </div>
            <button type="submit" className="ds-btn ds-btn-primary" disabled={busy} aria-busy={busy || undefined}>
              {busy ? (strings.contactSending ?? "Sending…") : (strings.contactSend ?? "Send message")}
            </button>
            <p data-shipsite-status role="status" aria-live="polite" className="ds-status">
              {status}
            </p>
          </form>
          <div className="ds-sections">
            {(c.sections || []).map((s) => (
              <section key={s.id} id={s.id} className="ds-section" aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`} className="ds-h2">
                  {s.title}
                </h2>
                {s.body ? renderParagraphs(s.body) : null}
                {renderSectionItems(s.items)}
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter config={config} strings={strings} />
    </>
  );
}
