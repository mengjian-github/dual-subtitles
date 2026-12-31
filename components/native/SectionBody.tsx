import type { ReactNode } from "react";
import type { UiStrings } from "@/lib/ui-strings";
import { renderParagraphs, renderRich, renderSectionItems, renderSteps } from "./rich";

export type SectionItem = { title?: string; body?: string };

export type ContentSection = {
  id: string;
  title?: string;
  body?: string;
  items?: SectionItem[];
  steps?: string[];
  table?: {
    caption?: string;
    columns: string[];
    rows?: { cells?: string[] }[];
    lastCheckedAt?: string;
  };
  image?: { src?: string; alt?: string; caption?: string };
  video?: unknown;
};

export type FaqItem = { question: string; answer: string };

export function ContentTable({ table }: { table: NonNullable<ContentSection["table"]> }) {
  const columns = Array.isArray(table.columns) ? table.columns : [];
  const rows = Array.isArray(table.rows) ? table.rows : [];
  return (
    <div className="ds-table-wrap ss-scroll">
      <table className="ds-table">
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((col, i) => (
              <th key={i} scope="col">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {(row.cells || []).map((cell, c) => (
                <td key={c}>{renderRich(String(cell ?? ""))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <p className="ds-table-date">
          <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
        </p>
      ) : null}
    </div>
  );
}

export function FaqList({ items }: { items?: FaqItem[] }) {
  const faq = Array.isArray(items) ? items : [];
  if (!faq.length) return null;
  return (
    <div className="ds-faq">
      {faq.map((item, i) => (
        <details key={i} className="ds-faq-item">
          <summary>{item.question}</summary>
          <div className="ds-faq-body">{renderParagraphs(item.answer)}</div>
        </details>
      ))}
    </div>
  );
}

export function SectionBlock({
  section,
  strings,
  children,
}: {
  section: ContentSection;
  strings: UiStrings;
  children?: ReactNode;
}) {
  if (section.id === "faq") {
    return (
      <section className="ds-section" id="faq" aria-labelledby="faq-title">
        <h2 id="faq-title">{section.title}</h2>
        {section.body ? <div className="ds-prose">{renderParagraphs(section.body)}</div> : null}
        {children}
      </section>
    );
  }
  return (
    <section className="ds-section" id={section.id} aria-labelledby={`${section.id}-title`}>
      {section.title ? <h2 id={`${section.id}-title`}>{section.title}</h2> : null}
      {section.body ? <div className="ds-prose">{renderParagraphs(section.body)}</div> : null}
      {renderSectionItems(section.items as never)}
      {renderSteps(section.steps)}
      {children}
      {section.table ? <ContentTable table={section.table} /> : null}
      {section.id === "faq" ? <FaqList items={[]} /> : null}
      {strings ? null : null}
    </section>
  );
}

export function ContentSections({
  content,
  strings,
  skip,
}: {
  content: { sections?: unknown; faq?: unknown };
  strings: UiStrings;
  skip?: string[];
}) {
  const sections = (Array.isArray(content.sections) ? content.sections : []) as ContentSection[];
  const skipSet = new Set(skip || []);
  const faq = (Array.isArray(content.faq) ? content.faq : []) as FaqItem[];
  return (
    <>
      {sections
        .filter((s) => !skipSet.has(s.id))
        .map((section) => (
          <SectionBlock key={section.id} section={section} strings={strings}>
            {section.id === "faq" ? <FaqList items={faq} /> : null}
          </SectionBlock>
        ))}
    </>
  );
}
