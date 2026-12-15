/**
 * The Tripwire mark: two posts with a wire between them. The wire is flat until a news event trips it
 * into a spike. While the market is open a spark runs along it and the halo at the peak pulses.
 * Spec: tripwire-handoff Logo.html (48×48 box).
 */
const WIRE = "M7 30H18.5L24 9.5L29.5 30H41";

export function TripwireMark({ size = 48, live = false, className, title = "Tripwire" }: { size?: number; live?: boolean; className?: string; title?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="none" role="img" aria-label={title}>
      <path d="M7 26.5V41M41 26.5V41" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      <path d={WIRE} stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      {live && (
        <path className="tw-spark" d={WIRE} pathLength={100} stroke="var(--brand)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      )}
      <circle className={live ? "tw-halo" : undefined} cx="24" cy="9.5" r="6.4" fill="var(--brand)" opacity=".18" />
      <circle cx="24" cy="9.5" r="3.3" fill="var(--brand)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="tw-wm">
      <b>Tripwire</b>
      <small>Anchorline Capital pilot</small>
    </span>
  );
}
