import React from "react";

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Render a string with [label](href) inline links as React nodes. */
export function renderRich(text: string): React.ReactNode {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  while ((match = LINK_RE.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const href = match[2];
    const label = match[1];
    const external = /^https?:\/\//i.test(href);
    out.push(
      <a
        key={`l${key++}`}
        href={href}
        {...(external ? { rel: "noopener noreferrer", target: "_blank" } : {})}
      >
        {label}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.length ? out : text;
}

/** Render body copy as paragraphs (blank-line separated) with inline links. */
export function renderParagraphs(text: string): React.ReactNode {
  if (!text) return null;
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return paras.map((para, i) => <p key={i}>{renderRich(para)}</p>);
}

export type RichItem = { title?: string; body?: string };
export type RichSection = {
  id: string;
  title: string;
  body?: string;
  items?: RichItem[];
  steps?: string[];
  table?: { columns?: string[]; rows?: string[][] } | null;
};

type MaybeItem = string | RichItem;

export function renderSectionItems(items?: MaybeItem[]): React.ReactNode {
  if (!Array.isArray(items) || !items.length) return null;
  return (
    <ul>
      {items.map((item, i) => {
        if (typeof item === "string") {
          return <li key={i}>{renderRich(item)}</li>;
        }
        return (
          <li key={i}>
            {item?.title ? <strong>{item.title}: </strong> : null}
            {item?.body ? renderRich(String(item.body)) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function renderSteps(steps?: MaybeItem[]): React.ReactNode {
  if (!Array.isArray(steps) || !steps.length) return null;
  return (
    <ol>
      {steps.map((step, i) => {
        if (typeof step === "string") {
          return <li key={i}>{renderRich(step)}</li>;
        }
        return (
          <li key={i}>
            {step?.title ? <strong>{step.title}: </strong> : null}
            {step?.body ? renderRich(String(step.body)) : null}
          </li>
        );
      })}
    </ol>
  );
}
