import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { LegalDocument } from "./LegalDocument";

export function CookiesPage({ route, content, config }: { route: Route; content: PageContent; config: SiteConfig }) {
  return <LegalDocument route={route} content={content} config={config} strings={uiStringsFor("en")} />;
}
