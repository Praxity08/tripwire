"use client";

// "On this page" links; the section currently in view is brand-tinted.

import { useEffect, useState } from "react";
import type { ExplainerSection } from "./Explainer";

export function Toc({ sections }: { sections: ExplainerSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-110px 0px -55% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);
  return (
    <nav style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
      {sections.map((s) => (
        <a key={s.id} href={`#${s.id}`} className={`ex-toc${s.id === active ? " on" : ""}`}>
          {s.title}
        </a>
      ))}
    </nav>
  );
}
