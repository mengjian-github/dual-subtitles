"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AccountArea } from "@/components/AccountArea";
import { SiteEvents } from "@/components/SiteEvents";
import type { SiteConfig } from "@/lib/site-config";
import type { UiStrings } from "@/lib/ui-strings";

type ChromeProps = {
  config: SiteConfig;
  currentPath?: string;
  strings?: Partial<UiStrings>;
};

function normalizePath(path: string | undefined | null): string {
  if (!path) return "/";
  if (path.length > 1 && !path.endsWith("/")) return path + "/";
  return path;
}

function brandName(config: SiteConfig): string {
  const c = config as unknown as { brandName?: string; siteName?: string; name?: string };
  return c.brandName || c.siteName || c.name || "Dual Subtitles";
}

export function SiteHeader({ config, currentPath, strings }: ChromeProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const path = normalizePath(currentPath || pathname);
  const nav = config.nav;
  const allLinks = Array.isArray(nav) && nav.length ? nav : [
    { label: "Dual Subtitles", href: "/" },
    { label: "Pricing", href: "/pricing/" },
  ];
  // The brand link already opens Home; a nav entry for "/" would repeat it on the row.
  const links = allLinks.filter((link) => link.href !== "/" && link.href !== "");
  const brand = brandName(config);
  const menuLabel = strings?.menu ?? "Menu";
  const closeLabel = strings?.closeMenu ?? "Close menu";

  useEffect(() => {
    setOpen(false);
  }, [path]);

  return (
    <header className="site-header">
      <SiteEvents />
      <div className="site-header-inner">
        <a className="site-brand" href="/" aria-label={brand}>
          {config.brandLogo ? (
            <img src={config.brandLogo} alt="" width={30} height={30} className="brand-logo" />
          ) : null}
          <span className="site-brand-name">{brand}</span>
        </a>
        <nav className="site-nav" aria-label={strings?.navLabel ?? "Main"}>
          {links.map((link) => {
            const active = normalizePath(link.href) === path;
            return (
              <a
                key={link.href + link.label}
                href={link.href}
                className="site-nav-link"
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </a>
            );
          })}
        </nav>
        <div className="site-header-end">
          <div className="site-account">
            <AccountArea layout="menu" />
          </div>
          <button
            type="button"
            className="site-menu-toggle"
            aria-expanded={open}
            aria-controls="site-drawer"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? closeLabel : menuLabel}
          </button>
        </div>
      </div>
      <div id="site-drawer" className="site-drawer" hidden={!open}>
        <nav className="site-drawer-nav" aria-label={strings?.navLabel ?? "Main"}>
          {links.map((link) => {
            const active = normalizePath(link.href) === path;
            return (
              <a
                key={link.href + link.label}
                href={link.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            );
          })}
        </nav>
        <div className="site-drawer-account">
          <AccountArea layout="list" />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ config, strings }: ChromeProps) {
  const groups = config.footerGroups;
  const note = config.footerNote || "";
  const brand = brandName(config);

  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <a className="site-brand" href="/" aria-label={brand}>
            {config.brandLogo ? (
              <img src={config.brandLogo} alt="" width={26} height={26} className="brand-logo" />
            ) : null}
            <span className="site-brand-name">{brand}</span>
          </a>
          {note ? <p className="site-footer-note">{note}</p> : null}
          <p className="site-footer-built">
            <a href="https://shipsite.ai" rel="noopener noreferrer" target="_blank">
              {strings?.builtWithShipsite ?? "Built with ShipSite"}
            </a>
          </p>
        </div>
        <div className="site-footer-groups">
          {Array.isArray(groups)
            ? groups.map((group) => (
                <div key={group.title} className="site-footer-group">
                  <h2 className="site-footer-heading">{group.title}</h2>
                  <ul>
                    {group.links.map((link) => (
                      <li key={link.href}>
                        <a href={link.href}>{link.label}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            : null}
        </div>
      </div>
    </footer>
  );
}

export default { SiteHeader, SiteFooter };
