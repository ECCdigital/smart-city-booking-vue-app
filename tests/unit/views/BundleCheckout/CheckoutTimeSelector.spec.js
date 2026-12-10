import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import Vue from "vue";
import VueTheMask from "vue-the-mask";
import CheckoutTimeSelector from "@/views/BundleCheckout/CheckoutTimeSelector.vue";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

Vue.use(VueTheMask);

// Wednesday, 07.10.2026, noon local time.
const NOW = new Date(2026, 9, 7, 12, 0, 0);

function leadItem() {
  return {
    bookableId: "room",
    amount: 1,
    valid: true,
    bookable: {
      id: "room",
      tenantId: "t1",
      title: "Raum",
      isScheduleRelated: true,
      minBookingDuration: 0,
      maxBookingDuration: null,
    },
  };
}

function mountSelector() {
  return mountComponent(CheckoutTimeSelector, {
    propsData: { leadItem: leadItem() },
    stubs: { CheckoutCalendar: true, TimezoneWarning: true },
  });
}

/** The text field under its label, e.g. „Startdatum“. */
function field(wrapper, label) {
  const found = wrapper
    .findAll(".v-text-field")
    .filter((w) => w.find("label").text() === label);
  return found.at(0);
}

async function type(wrapper, label, value) {
  const input = field(wrapper, label).find("input");
  await input.setValue(value);
  await input.trigger("blur");
  await flushPromises();
}

function messages(wrapper, label) {
  return field(wrapper, label).find(".v-messages").text();
}

/**
 * The old checkout takes no typed date before today (ECCdigital/tickets#188):
 * the date picker had a minimum, the typed field had none. The end date
 * carries „Enddatum muss nach dem Startdatum liegen“ again.
 */
describe("CheckoutTimeSelector - typed dates", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refuses a typed start date before today and keeps it out of the booking", async () => {
    const wrapper = mountSelector();

    await type(wrapper, "Startdatum", "14.06.2024");

    expect(messages(wrapper, "Startdatum")).toBe(
      "Das Datum darf nicht vor heute liegen"
    );
    const selected = wrapper.emitted("booking-time-selected") || [];
    expect(selected).toHaveLength(0);
  });

  it("takes today and a later date", async () => {
    const wrapper = mountSelector();

    await type(wrapper, "Startdatum", "07.10.2026");
    expect(messages(wrapper, "Startdatum")).toBe("");

    await type(wrapper, "Startdatum", "21.10.2026");
    expect(messages(wrapper, "Startdatum")).toBe("");
  });

  it("refuses a typed end date before today", async () => {
    const wrapper = mountSelector();

    await type(wrapper, "Enddatum", "01.01.2025");

    expect(messages(wrapper, "Enddatum")).toBe(
      "Das Datum darf nicht vor heute liegen"
    );
  });

  it("refuses an end date before the start date", async () => {
    const wrapper = mountSelector();

    await type(wrapper, "Startdatum", "21.10.2026");
    await type(wrapper, "Enddatum", "14.10.2026");

    expect(messages(wrapper, "Enddatum")).toBe(
      "Enddatum muss nach dem Startdatum liegen"
    );
  });
});

function timePeriodItem(minBookingDuration) {
  return {
    bookableId: "e-roller",
    amount: 1,
    valid: true,
    bookable: {
      id: "e-roller",
      tenantId: "t1",
      title: "E-Roller",
      isTimePeriodRelated: true,
      minBookingDuration,
      maxBookingDuration: null,
    },
  };
}

function mountTimePeriodSelector(minBookingDuration = 1) {
  return mountComponent(CheckoutTimeSelector, {
    propsData: { leadItem: timePeriodItem(minBookingDuration) },
    stubs: {
      CheckoutCalendar: true,
      TimezoneWarning: true,
      CheckoutTimePeriodPicker: true,
    },
  });
}

/** Picks a period the way `CheckoutTimePeriodPicker` hands it over. */
async function pickPeriod(wrapper, begin, end) {
  wrapper
    .findComponent({ name: "CheckoutTimePeriodPicker" })
    .vm.$emit("input", { timeBegin: begin.getTime(), timeEnd: end.getTime() });
  await flushPromises();
}

function lastSelected(wrapper) {
  const selected = wrapper.emitted("booking-time-selected") || [];
  return selected[selected.length - 1][0];
}

/**
 * A fixed time period is taken as it is, begin and end: the minimum duration
 * of a free choice moved the end to begin plus that duration, and the backend
 * refused the incomplete period. The day is the local one, not the UTC one.
 */
describe("CheckoutTimeSelector - fixed time periods", () => {
  const originalTz = process.env.TZ;

  beforeAll(() => {
    // East of UTC, where a period before 01:00 (02:00 in summer) is the
    // day before in UTC.
    process.env.TZ = "Europe/Berlin";
  });

  afterAll(() => {
    process.env.TZ = originalTz;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 1, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps begin and end of the period despite a minimum duration", async () => {
    const wrapper = mountTimePeriodSelector(1);
    const begin = new Date(2026, 11, 13, 16, 0);
    const end = new Date(2026, 11, 13, 22, 0);

    await pickPeriod(wrapper, begin, end);

    expect(lastSelected(wrapper)).toEqual({
      begin: begin.getTime(),
      end: end.getTime(),
    });
  });

  it.each([
    [2, 8],
    [8, 16],
    [16, 22],
  ])("takes the period %i:00 to %i:00 whole", async (from, to) => {
    const wrapper = mountTimePeriodSelector(1);
    const begin = new Date(2026, 11, 13, from, 0);
    const end = new Date(2026, 11, 13, to, 0);

    await pickPeriod(wrapper, begin, end);

    expect(lastSelected(wrapper)).toEqual({
      begin: begin.getTime(),
      end: end.getTime(),
    });
  });

  it.each([
    ["winter", new Date(2026, 11, 13, 0, 0), new Date(2026, 11, 13, 2, 0)],
    ["summer", new Date(2026, 6, 13, 1, 0), new Date(2026, 6, 13, 3, 0)],
  ])(
    "keeps the day of a period early in the morning (%s)",
    async (_, begin, end) => {
      const wrapper = mountTimePeriodSelector(0);

      await pickPeriod(wrapper, begin, end);

      expect(lastSelected(wrapper)).toEqual({
        begin: begin.getTime(),
        end: end.getTime(),
      });
    }
  );
});

describe("CheckoutTimeSelector - free choice with a minimum duration", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves the end to begin plus the minimum duration", async () => {
    const item = leadItem();
    item.bookable.minBookingDuration = 2;
    const wrapper = mountComponent(CheckoutTimeSelector, {
      propsData: { leadItem: item },
      stubs: { CheckoutCalendar: true, TimezoneWarning: true },
    });

    await type(wrapper, "Startdatum", "21.10.2026");
    await type(wrapper, "Startzeit", "10:00");

    expect(lastSelected(wrapper)).toEqual({
      begin: new Date(2026, 9, 21, 10, 0).getTime(),
      end: new Date(2026, 9, 21, 12, 0).getTime(),
    });
  });
});

/**
 * A weekly long-range bookable offers its calendar weeks in German, whatever
 * the browser's language (ECCdigital/tickets#1613).
 */
describe("CheckoutTimeSelector - calendar weeks", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Wednesday, 25.11.2026: the next week starts on Monday, 30.11.2026.
    vi.setSystemTime(new Date(2026, 10, 25, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the next week „30.11.2026 - 04.12.2026“", async () => {
    const wrapper = mountComponent(CheckoutTimeSelector, {
      propsData: {
        leadItem: {
          ...leadItem(),
          bookable: {
            ...leadItem().bookable,
            isScheduleRelated: false,
            isLongRange: true,
            longRangeOptions: { type: "week" },
          },
        },
      },
      stubs: { CheckoutCalendar: true, TimezoneWarning: true },
    });
    await flushPromises();

    const weeks = wrapper
      .findAllComponents({ name: "v-select" })
      .filter((w) => w.props("label") === "Kalenderwoche")
      .at(0);
    expect(weeks.props("items")[0].label).toBe("30.11.2026 - 04.12.2026");
  });
});
