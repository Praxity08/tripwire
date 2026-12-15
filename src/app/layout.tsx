import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { TripwireMark } from "@/components/Logo";
import { DataSwitch } from "@/components/shell/DataSwitch";
import { MarketBackground } from "@/components/shell/MarketBackground";
import { Crumb, MobileTabs, SideNav } from "@/components/shell/Nav";
import { THEME_SCRIPT, ThemeToggle } from "@/components/shell/ThemeToggle";
import { TickerTape } from "@/components/shell/TickerTape";
import { Banner } from "@/components/ui";
import { liveStatus } from "@/lib/dashboard";
import { sampleMode } from "@/lib/sample";
import { fmtIST } from "@/lib/time";
import { grotesk, inter, mono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Tripwire · Anchorline Capital", template: "%s · Tripwire" },
  description: "Tripwire: an autonomous, news-driven paper-trading pilot for Anchorline Capital. A news event trips it in; a three-day timer trips it out.",
};

const timeOnly = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const s = await liveStatus().catch(() => ({ marketOpen: null, lastRun: null }));
  // Live / Sample switch: each site points at the other one.
  const dataSide = sampleMode() ? ("sample" as const) : ("live" as const);
  const otherSite = sampleMode() ? process.env.LIVE_SITE_URL : process.env.SAMPLE_SITE_URL;
  const live = s.marketOpen === true;
  const liveLabel = s.marketOpen === null ? "Market status unknown" : live ? "Market open" : "Market closed";
  const lastRunLong = s.lastRun ? fmtIST(s.lastRun).replace(" IST", "") : "not yet";
  const lastRunShort = s.lastRun ? `${timeOnly(s.lastRun)} IST` : "not yet";
  const dot = live ? undefined : { background: "var(--ink-3)", animation: "none" };

  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {sampleMode() && <meta name="robots" content="noindex, nofollow" />}
      </head>
      <body>
        <div className="tw">
          <MarketBackground />
          <div className="tw-app">
            <SideNav live={live} liveLabel={liveLabel} lastRun={lastRunLong} />
            <div className="tw-main">
              <header className="tw-top">
                <Crumb />
                <div className="tw-topr">
                  <span className="tw-pill">
                    <span className="tw-dot" aria-hidden="true" style={dot} />
                    <b>{liveLabel}</b> · last run {lastRunShort}
                  </span>
                  <span className="tw-pill tw-paper">
                    <Icon name="paper" size={16} />
                    <b>Paper account</b> · no real money
                  </span>
                  <DataSwitch current={dataSide} otherUrl={otherSite} />
                  <ThemeToggle />
                </div>
              </header>
              <div className="tw-hm">
                <TickerTape />
              </div>

              <header className="tw-mtop">
                <div className="tw-mrow">
                  <Link className="tw-mbrand" href="/" aria-label="Tripwire home">
                    <span className="tw-logo">
                      <TripwireMark size={34} live={live} />
                    </span>
                    <span className="tw-wm">
                      <b>Tripwire</b>
                      <small>Anchorline Capital pilot</small>
                    </span>
                  </Link>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className="tw-pill tw-paper" style={{ height: 32, padding: "0 12px" }}>
                      <Icon name="paper" size={15} />
                      <b>Paper account</b>
                    </span>
                    <ThemeToggle />
                  </div>
                </div>
                {otherSite && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                    <DataSwitch current={dataSide} otherUrl={otherSite} compact />
                  </div>
                )}
                <MobileTabs />
                <div className="tw-mlive">
                  <span className="tw-dot" aria-hidden="true" style={dot} />
                  <span>
                    <b style={{ color: "var(--ink)" }}>{liveLabel}</b> · last run {lastRunLong === "not yet" ? "not yet" : `${lastRunLong} IST`}
                  </span>
                </div>
                <TickerTape />
              </header>

              <main className="tw-body" data-page>
                {sampleMode() && (
                  <Banner kind="unk">
                    <b>Sample data.</b> This copy of the dashboard is filled with made-up trades to show how it looks once the pilot is running.
                    None of it is real.{" "}
                    {process.env.LIVE_SITE_URL ? (
                      <>
                        The live system is at{" "}
                        <a className="tw-ext" href={process.env.LIVE_SITE_URL}>
                          {process.env.LIVE_SITE_URL.replace(/^https?:\/\//, "")}
                        </a>
                        .
                      </>
                    ) : (
                      "The live system is not affected."
                    )}
                  </Banner>
                )}
                {children}
                <footer className="tw-foot">
                  <span>
                    <b>Tripwire</b> · built for the Anchorline Capital pilot, 14–18 Dec 2026
                  </span>
                  <span>Alpaca paper trading only. Nothing here is investment advice.</span>
                </footer>
              </main>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
