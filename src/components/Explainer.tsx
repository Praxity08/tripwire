// Shared layout for the "How Tripwire works" pages (tripwire-handoff explainers.py → shell()).
// Article column + sticky aside ("On this page" + the explainer list), previous/next cards at the bottom.
// `wide` (How it works) swaps the aside for a pill jump bar so the flowchart has room.

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { EXPLAINER_ORDER } from "./tabs";
import { PageHeader } from "./ui";
import { Toc } from "./ExplainerToc";

export interface ExplainerSection {
  id: string;
  title: string;
}

export function ExplainerLayout({
  href,
  kicker,
  title,
  sub,
  sections,
  wide = false,
  children,
}: {
  /** this page's route, e.g. "/scoring" */
  href: string;
  kicker: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** anchors in page order, for the table of contents */
  sections: ExplainerSection[];
  wide?: boolean;
  /** the page's sections (usually <Card id=…> elements) */
  children: ReactNode;
}) {
  const i = EXPLAINER_ORDER.findIndex((t) => t.href === href);
  const prev = i > 0 ? EXPLAINER_ORDER[i - 1] : null;
  const next = i >= 0 && i < EXPLAINER_ORDER.length - 1 ? EXPLAINER_ORDER[i + 1] : null;
  const pn = (
    <div className="tw-g c-1-1" style={{ gap: 12 }}>
      {prev ? (
        <Link className="tw-card ov-link theme-fade" href={prev.href} style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 12 }}>
          <Icon name="left" size={18} />
          <div>
            <small className="tw-mute">Previous</small>
            <div>
              <b>{prev.label}</b>
            </div>
          </div>
        </Link>
      ) : (
        <span />
      )}
      <Link
        className="tw-card ov-link theme-fade"
        href={next ? next.href : "/"}
        style={{ padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, textAlign: "right" }}
      >
        <div>
          <small className="tw-mute">{next ? "Next" : "Back to"}</small>
          <div>
            <b>{next ? next.label : "Overview"}</b>
          </div>
        </div>
        <Icon name="right" size={18} />
      </Link>
    </div>
  );

  if (wide) {
    return (
      <>
        <PageHeader kicker={kicker} title={title} sub={sub} />
        <nav className="tw-jump" aria-label="On this page">
          {sections.map((s) => (
            <a key={s.id} className="tw-jl" href={`#${s.id}`}>
              {s.title}
            </a>
          ))}
        </nav>
        <div className="ex-main">
          {children}
          {pn}
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader kicker={kicker} title={title} sub={sub} />
      <div className="ex-wrap">
        <div className="ex-main">
          {children}
          {pn}
        </div>
        <aside className="ex-aside">
          <div className="tw-card theme-fade" style={{ padding: "16px 18px" }}>
            <p className="tw-ov">On this page</p>
            <Toc sections={sections} />
          </div>
          <div className="tw-card theme-fade" style={{ padding: "16px 18px" }}>
            <p className="tw-ov">How Tripwire works</p>
            <nav style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
              {EXPLAINER_ORDER.map((t) => (
                <Link key={t.href} href={t.href} className={`ex-toc${t.href === href ? " on" : ""}`} aria-current={t.href === href ? "page" : undefined}>
                  {t.label}
                </Link>
              ))}
            </nav>
          </div>
        </aside>
      </div>
    </>
  );
}
