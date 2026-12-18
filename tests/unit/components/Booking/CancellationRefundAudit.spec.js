import { describe, expect, it } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";

import CancellationRefundAudit from "@/components/Booking/CancellationRefundAudit.vue";

function policyOf(audit) {
  const wrapper = mountComponent(CancellationRefundAudit, {
    propsData: { audit },
  });
  const policy = wrapper.find(".cancellation-refund-panel__policy");
  return policy.exists() ? policy.text() : "";
}

/**
 * The refund was fixed at the cancellation, so the audit's policy line names
 * no tier: a rejected request says it was free of charge, an override names
 * both percentages, anything else has no line.
 */
describe("CancellationRefundAudit", () => {
  it("says a rejected request was free of charge", () => {
    expect(
      policyOf({
        rejection: true,
        originalAmountEur: 25,
        refundAmountEur: 25,
        cancellationFeeEur: 0,
      })
    ).toBe(
      "Die Anfrage wurde abgelehnt. Das Ablehnen war für den Buchenden kostenfrei: Es wurde kein Betrag einbehalten."
    );
  });

  it("names the suggested and the applied percentage of an override", () => {
    expect(
      policyOf({
        adminOverride: true,
        suggestedRefundPercentage: 50,
        appliedRefundPercentage: 80,
        originalAmountEur: 25,
        refundAmountEur: 20,
      })
    ).toBe(
      "Die Mandantenregel schlug 50 % vor. Angewendet wurden 80 % (Admin-Überschreibung)."
    );
  });

  it("has no policy line without an override", () => {
    expect(
      policyOf({
        appliedRefundPercentage: 50,
        originalAmountEur: 25,
        refundAmountEur: 12.5,
      })
    ).toBe("");
  });
});

/**
 * An accepted withdrawal words the audit as one: its title and the line of
 * the time name the withdrawal, a cancellation keeps its words, and the
 * amounts stay the same either way.
 */
describe("CancellationRefundAudit wording", () => {
  const CANCELLED_AT = new Date(2026, 11, 15, 14, 45).getTime();
  const audit = {
    cancelledFrom: "confirmed",
    cancelledAt: CANCELLED_AT,
    originalAmountEur: 142.73,
    refundAmountEur: 142.73,
    cancellationFeeEur: 0,
    appliedRefundPercentage: 100,
  };

  function mountAudit(status) {
    return mountComponent(CancellationRefundAudit, {
      propsData: { audit, status },
    });
  }

  function amountsOf(wrapper) {
    return wrapper.find(".refund-amounts").text();
  }

  it("names the withdrawal in the title and the time", () => {
    const wrapper = mountAudit("withdrawn");

    expect(wrapper.text()).toContain("Erstattung bei Widerruf");
    expect(wrapper.text()).not.toContain("Stornierung");
    expect(wrapper.find(".cancellation-refund-panel__footer").text()).toBe(
      "Widerrufen am: 15.12.2026, 14:45"
    );
  });

  it("keeps the words of a cancellation", () => {
    const wrapper = mountAudit("cancelled");

    expect(wrapper.text()).toContain("Erstattung bei Stornierung");
    expect(wrapper.text()).not.toContain("Widerruf");
    expect(wrapper.find(".cancellation-refund-panel__footer").text()).toBe(
      "Storniert am: 15.12.2026, 14:45"
    );
  });

  it("shows the same amounts for a withdrawal as for a cancellation", () => {
    expect(amountsOf(mountAudit("withdrawn"))).toBe(
      amountsOf(mountAudit("cancelled"))
    );
  });
});
