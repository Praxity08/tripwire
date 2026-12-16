import { describe, expect, it } from "vitest";
import { confirmsFdaEvent } from "../src/lib/labels";

describe("confirmsFdaEvent", () => {
  it.each([
    "FDA approves Acme's drug for adults with migraine",
    "The U.S. Food and Drug Administration has approved ZYX-101 for the treatment of psoriasis.",
    "Acme receives FDA approval for its insulin pump",
    "The device was cleared by the FDA under a 510(k) clearance.",
    "BioCo announced its pivotal Phase 3 trial met its primary endpoint with statistically significant improvement.",
    "Positive topline results from the Phase III ARC study, which met both primary endpoints.",
    "FDA granted accelerated approval to the therapy on Tuesday.",
    "Acme today announced that the U.S. Food and Drug Administration (FDA) has approved ACM-12 tablets.",
    "The company received U.S. Food and Drug Administration (FDA) 510(k) clearance for its monitor.",
  ])("accepts: %s", (t) => expect(confirmsFdaEvent(t)).toBe(true));

  it.each([
    "Alkermes announced positive topline results from the Phase 2 Vibrance-3 study, meeting primary and secondary endpoints with statistically significant improvements. The results support the advancement of the program into Phase 3.",
    "Novo Nordisk Receives ANVISA Approval for FREHEMGO in Brazil",
    "Cogent Biosciences Submits IND Application for CGT1145",
    "The FDA accepted the company's New Drug Application for review and set a PDUFA date of 14 March.",
    "The company plans to submit an application seeking FDA approval next year.",
    "Phase 1 data showed the drug was well tolerated; a Phase 3 trial is planned for 2027.",
    "The European Medicines Agency approved the drug for use in the EU.",
    "FDA grants Breakthrough Therapy designation to Acme's lead candidate.",
  ])("rejects: %s", (t) => expect(confirmsFdaEvent(t)).toBe(false));

});
