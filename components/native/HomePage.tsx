import type { NativePageProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { MergeTool } from "./MergeTool";
import { ContentSections } from "./SectionBody";
import { renderRich } from "./rich";

type HomeContent = {
  h1?: string;
  heroText?: string;
  ctas?: { label?: string; href?: string; primary?: boolean }[];
  sections?: { id?: string }[];
};

export function HomePage({ route, content, config }: NativePageProps) {
  const c = content as unknown as HomeContent;
  const strings = uiStringsFor(
    (config as unknown as { language?: string }).language || "en",
  );
  const h1 = c.h1 || "Merge or Translate Subtitles";
  const sections = Array.isArray(c.sections) ? (c.sections as never[]) : [];
  const toolFirst = sections.filter((s) => (s as { id?: string }).id === "tool");
  const rest = sections.filter((s) => (s as { id?: string }).id !== "tool");
  const ctas = Array.isArray(c.ctas) ? c.ctas : [];
  const path = (route as unknown as { path?: string })?.path || "/";

  return (
    <>
      <a className="ss-skip" href="#main">
        {strings.skip}
      </a>
      <SiteHeader config={config} currentPath={path} strings={strings} />
      <main id="main" className="ds-home">
        <section className="ds-tool-hero ds-wrap" aria-labelledby="home-title">
          <h1 id="home-title" className="ds-tool-title">
            {h1}
          </h1>
          <div id="tool" className="ds-tool-slot">
            <MergeTool strings={strings} />
          </div>
          {c.heroText ? (
            <p className="ds-tool-lede">{renderRich(c.heroText)}</p>
          ) : null}
          {ctas.length ? (
            <div className="ds-cta-row">
              {ctas.map((cta, i) => {
                const label = cta.label || "";
                const isPaid = /pro|studio|upgrade|get /i.test(label) && cta.primary;
                const href = isPaid
                  ? "/api/pay/checkout?plan=pro"
                  : cta.href || "/";
                return (
                  <a
                    key={i}
                    className={`ds-btn ${cta.primary ? "ds-btn-primary" : "ds-btn-quiet"}`}
                    href={href}
                    {...(isPaid
                      ? {
                          "data-shipsite-checkout": "",
                          "data-product": "pro",
                          "data-shipsite-cta": "",
                          "data-shipsite-moment": "page",
                          "data-shipsite-offer": "pro-intro",
                        }
                      : {})}
                  >
                    {label}
                  </a>
                );
              })}
            </div>
          ) : null}
        </section>
        <div className="ds-wrap ds-home-body">
          <ContentSections content={{ sections: toolFirst as never[] }} strings={strings} />
          <ContentSections content={{ sections: rest as never[] }} strings={strings} />
        </div>
        <div className="ds-wrap ds-back-row">
          <a className="ds-back" href="#tool">
            {strings.backToTool}
          </a>
        </div>
      </main>
      <SiteFooter config={config} strings={strings} />
    </>
  );
}

export default HomePage;
