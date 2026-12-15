"use client";

// Live / Sample switch. The live system and the sample copy are separate sites (separate databases),
// so each side is a link to the same page on the other site. Hidden when the other site's address isn't set.

import { usePathname } from "next/navigation";

export function DataSwitch({ current, otherUrl, compact = false }: { current: "live" | "sample"; otherUrl?: string; compact?: boolean }) {
  const path = usePathname() || "/";
  if (!otherUrl) return null;
  const other = `${otherUrl.replace(/\/$/, "")}${path}`;
  const item = (key: "live" | "sample", label: string) =>
    key === current ? (
      <span className="on" aria-current="page">
        {key === "live" && <i className="lv" aria-hidden="true" />}
        {label}
      </span>
    ) : (
      <a href={other} title={key === "live" ? "Open this page on the live system" : "Open this page with made-up sample data"}>
        {key === "live" && <i className="lv" aria-hidden="true" />}
        {label}
      </a>
    );
  return (
    <nav className={`tw-seg${compact ? " sm" : ""}`} aria-label="Data shown">
      {item("live", "Live")}
      {item("sample", compact ? "Sample" : "Sample data")}
    </nav>
  );
}
