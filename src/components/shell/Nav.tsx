"use client";

// The only client parts of the shell: they read the current path for the active state.
// Everything else (opening on hover / keyboard focus, motion) is CSS in tripwire.css.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../icons";
import { TripwireMark } from "../Logo";
import { TABS, tabFor } from "../tabs";

function isActive(path: string, href: string) {
  return tabFor(path).href === href;
}

export function SideNav({ live, liveLabel, lastRun }: { live: boolean; liveLabel: string; lastRun: string }) {
  const path = usePathname() || "/";
  return (
    <div className="tw-rail">
      <nav className="tw-nav" aria-label="Main">
        <Link className="tw-brand" href="/" aria-label="Tripwire home">
          <span className="tw-logo">
            <TripwireMark size={40} live={live} />
          </span>
          <span className="tw-wm tw-fade">
            <b>Tripwire</b>
            <small>Anchorline Capital pilot</small>
          </span>
        </Link>
        {TABS.map((g) => (
          <div key={g.group} style={{ display: "contents" }}>
            <div className="tw-ng">
              <i />
              <span className="tw-fade">{g.group}</span>
            </div>
            {g.items.map((t) => {
              const on = isActive(path, t.href);
              return (
                <Link key={t.href} className={`tw-ni${on ? " on" : ""}`} href={t.href} aria-current={on ? "page" : undefined} aria-label={t.label}>
                  <Icon name={t.icon} size={22} />
                  <span className="tw-fade">{t.short}</span>
                </Link>
              );
            })}
          </div>
        ))}
        <div className="tw-live">
          <span className="tw-dot" aria-hidden="true" style={live ? undefined : { background: "var(--ink-3)", animation: "none" }} />
          <span className="tw-fade">
            <b>{liveLabel}</b>
            <small>Last run {lastRun}</small>
          </span>
        </div>
      </nav>
    </div>
  );
}

export function Crumb() {
  const t = tabFor(usePathname() || "/");
  return (
    <div className="tw-crumb">
      <span>{t.group}</span>
      <Icon name="right" size={14} sw={2} />
      <b key={t.href}>{t.short}</b>
    </div>
  );
}

export function MobileTabs() {
  const path = usePathname() || "/";
  return (
    <nav className="tw-mtabs" aria-label="Main">
      {TABS.map((g, gi) => (
        <div key={g.group} style={{ display: "contents" }}>
          {gi > 0 && <span className="tw-msep" aria-hidden="true" />}
          {g.items.map((t) => {
            const on = isActive(path, t.href);
            return (
              <Link key={t.href} className={`tw-mtab${on ? " on" : ""}`} href={t.href} aria-current={on ? "page" : undefined}>
                {t.short}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
