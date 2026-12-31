import type { SiteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import type { UiStrings } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderParagraphs, renderRich, renderSectionItems, renderSteps } from "./rich";

type LegalSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  steps?: string[];
};

type LegalContent = {
  title?: string;
  h1?: string;
  heroText?: string;
  lastUpdated?: string;
  sections?: LegalSection[];
  schema?: { dateModified?: string };
};

export type LegalDocumentProps = {
  config: SiteConfig;
  route: string | { path: string };
  content: PageContent;
  strings: UiStrings;
  children?: React.ReactNode;
};

export function LegalDocument({ config, route, content, strings, children }: LegalDocumentProps) {
  const c = content as unknown as LegalContent;
  const sections = Array.isArray(c.sections) ? c.sections : [];
  const updated = c.lastUpdated || c.schema?.dateModified || "";
  const h1 = c.h1 || c.title || "";

  return (
    <>
      <a className="ss-skip" href="#main">
        {strings.skip}
      </a>
      <SiteHeader config={config} currentPath={typeof route === "string" ? route : route.path} strings={strings} />
      <main id="main">
        <article className="ds-legal ds-wrap" aria-labelledby="doc-title">
          <p className="ds-kicker">{strings.legalLabel}</p>
          <h1 id="doc-title">{h1}</h1>
          {c.heroText ? <p className="ds-lede">{renderRich(c.heroText)}</p> : null}
          {updated ? (
            <p className="ds-updated">
              <time dateTime={updated}>{updated}</time>
            </p>
          ) : null}
          {sections.length > 1 ? (
            <nav className="ds-legal-toc" aria-label={strings.tocTitle}>
              {sections.map((s) => (
                <a key={s.id} href={`#${s.id}`}>
                  {s.title}
                </a>
              ))}
            </nav>
          ) : null}
          {children}
          {sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{s.title}</h2>
              {s.body ? renderParagraphs(s.body) : null}
              {renderSectionItems(s.items)}
              {renderSteps(s.steps)}
            </section>
          ))}
          <p className="ds-back-row">
            <a className="ds-back" href="/">
              {strings.backToTool}
            </a>
          </p>
        </article>
      </main>
      <SiteFooter config={config} strings={strings} />
    </>
  );
}
