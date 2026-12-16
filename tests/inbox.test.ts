import { describe, expect, it } from "vitest";
import { isTrustedSender, stripQuoted } from "../src/lib/inbox";

describe("stripQuoted", () => {
  it("keeps only the new text of a Gmail reply to the daily report", () => {
    const body = [
      "Please exclude the Energy sector for the rest of the pilot.",
      "",
      "Thanks, Karthik",
      "",
      "On Wed, 16 Dec 2026 at 19:00, Tripwire · Anchorline Capital <",
      "tripwired29@gmail.com> wrote:",
      "> TRIPWIRE DAILY REPORT · WED 16 DEC",
      "> Rule changes: Exclude the Airlines sector",
      "> Standing instructions: buy only on 8-K filings",
    ].join("\n");
    expect(stripQuoted(body)).toBe("Please exclude the Energy sector for the rest of the pilot.\n\nThanks, Karthik");
  });

  it("cuts at a one-line 'wrote:' header, Outlook headers and forwarded blocks", () => {
    expect(stripQuoted("No Tesla please.\nOn Wed, 16 Dec 2026, Tripwire <t@x.com> wrote:\n> report")).toBe("No Tesla please.");
    expect(stripQuoted("Raise the stop to 5%.\n\nFrom: Tripwire <t@x.com>\nSent: Wednesday\nSubject: report\nbody")).toBe("Raise the stop to 5%.");
    expect(stripQuoted("FYI\n---------- Forwarded message ---------\nold text")).toBe("FYI");
    expect(stripQuoted("Cap positions at 8%.\n-----Original Message-----\nold")).toBe("Cap positions at 8%.");
  });

  it("leaves a plain email alone", () => {
    const t = "Hi Tripwire, please don't buy Tesla (TSLA) for the rest of the pilot.\nOn Monday we review.\nThanks, Karthik";
    expect(stripQuoted(t)).toBe(t);
  });
});

describe("isTrustedSender", () => {
  it("trusts the squad address and the school domain, nothing else", () => {
    const list = ["squad_1@pg27.mesaschool.co", "@mesaschool.co"];
    expect(isTrustedSender("squad_1@pg27.mesaschool.co", list)).toBe(true);
    expect(isTrustedSender("karthik@mesaschool.co", list)).toBe(true);
    expect(isTrustedSender("someone@pg27.mesaschool.co", list)).toBe(true);
    expect(isTrustedSender("chitkaraparth@gmail.com", list)).toBe(false);
    expect(isTrustedSender("x@mesaschool.co.evil.com", list)).toBe(false);
  });
});
