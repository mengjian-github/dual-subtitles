import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { LegalDocument } from "./LegalDocument";

type LegalProps = { route: Route; content: PageContent; config: SiteConfig };

export function PrivacyPage({ route, content, config }: LegalProps) {
  return <LegalDocument route={route} content={content} config={config} strings={uiStringsFor("en")} />;
}
