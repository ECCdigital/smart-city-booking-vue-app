import { describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiPaymentService", () => ({ default: {} }));

import TenantEditPayments from "@/components/Tenant/Edit/TenantEditPayments.vue";

// GiroCockpit's test mode (ECCdigital/tickets#796): the backend asks
// GiroCheckout for the payment methods in test mode only for
// `paymentMode: "test"`, for live mode otherwise.
function giroCockpit(fields = {}) {
  return {
    type: "payment",
    id: "giroCockpit",
    title: "S-Public Services",
    paymentMerchantId: "",
    paymentProjectId: "",
    paymentSecret: "",
    paymentPurposeSuffix: "",
    active: true,
    ...fields,
  };
}

// The form edits the app in place, as `TenantOverview.vue` hands it over.
// The panel renders its fields once opened, as by a click on its header.
async function mountTab(app) {
  const wrapper = mountComponent(TenantEditPayments, {
    propsData: { tenant: { id: "t-1" }, apps: { giroCockpit: app } },
  });
  await flushPromises();
  await giroCockpitPanel(wrapper)
    .find(".v-expansion-panel-header")
    .trigger("click");
  await flushPromises();
  return wrapper;
}

function giroCockpitPanel(wrapper) {
  return wrapper
    .findAllComponents({ name: "AppPanel" })
    .filter((p) => p.props("title") === "GiroCockpit")
    .at(0);
}

function testModeSwitch(wrapper) {
  return giroCockpitPanel(wrapper)
    .findAll("input[role=switch]")
    .filter((input) => {
      const label = wrapper.find(`label[for="${input.attributes("id")}"]`);
      return label.exists() && label.text() === "Testmodus";
    })
    .at(0);
}

describe("TenantEditPayments, GiroCockpit test mode", () => {
  it("shows an app without paymentMode as live", async () => {
    const wrapper = await mountTab(giroCockpit());

    expect(testModeSwitch(wrapper).element.checked).toBe(false);
  });

  it("shows an app in test mode as such", async () => {
    const wrapper = await mountTab(giroCockpit({ paymentMode: "test" }));

    expect(testModeSwitch(wrapper).element.checked).toBe(true);
  });

  it("turns test mode on and off as paymentMode test and prod", async () => {
    const app = giroCockpit();
    const wrapper = await mountTab(app);

    await testModeSwitch(wrapper).trigger("click");
    expect(app.paymentMode).toBe("test");

    await testModeSwitch(wrapper).trigger("click");
    expect(app.paymentMode).toBe("prod");
  });
});

// The tenant's tax details as issuer of invoices.
function invoiceApp(fields = {}) {
  return {
    type: "payment",
    id: "invoice",
    title: "Rechnung",
    bank: "",
    iban: "",
    bic: "",
    accountHolder: "",
    daysUntilPaymentDue: null,
    active: true,
    ...fields,
  };
}

async function mountInvoiceTab(app) {
  const wrapper = mountComponent(TenantEditPayments, {
    propsData: { tenant: { id: "t-1" }, apps: { invoice: app } },
    // Users and roles permitted to pay by invoice load from the API.
    stubs: { UserRoleSelector: true },
  });
  await flushPromises();
  await wrapper
    .findAllComponents({ name: "AppPanel" })
    .filter((p) => p.props("title") === "Rechnung")
    .at(0)
    .find(".v-expansion-panel-header")
    .trigger("click");
  await flushPromises();
  return wrapper;
}

function labelOf(wrapper, input) {
  return wrapper.find(`label[for="${input.attributes("id")}"]`).text();
}

describe("TenantEditPayments, tax details of the invoice app", () => {
  it("shows the stored VAT ID and tax number in labelled fields", async () => {
    const wrapper = await mountInvoiceTab(
      invoiceApp({ tenantVatId: "DE123456789", tenantTaxNumber: "12/345" })
    );
    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    const taxNumber = wrapper.find("[data-test=tenant-tax-number]");

    expect(vatId.element.value).toBe("DE123456789");
    expect(taxNumber.element.value).toBe("12/345");
    expect(labelOf(wrapper, vatId)).toBe("USt-ID");
    expect(labelOf(wrapper, taxNumber)).toBe("Steuernummer");
  });

  it("ties the format hint to the VAT ID field", async () => {
    const wrapper = await mountInvoiceTab(invoiceApp());
    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    const describedBy = vatId.attributes("aria-describedby");

    expect(wrapper.find(`#${describedBy}`).text()).toContain("DE123456789");
    expect(vatId.attributes("aria-invalid")).toBe("false");
  });

  it("lets both fields stay empty", async () => {
    const wrapper = await mountInvoiceTab(invoiceApp());

    expect(await wrapper.vm.validate()).toBe(true);
  });

  it("stores the values typed, without blanks at the edges", async () => {
    const app = invoiceApp();
    const wrapper = await mountInvoiceTab(app);

    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    await vatId.trigger("focus");
    await vatId.setValue("  DE123456789 ");
    await vatId.trigger("blur");
    const taxNumber = wrapper.find("[data-test=tenant-tax-number]");
    await taxNumber.trigger("focus");
    await taxNumber.setValue(" 12/345/67890  ");
    await taxNumber.trigger("blur");

    expect(app.tenantVatId).toBe("DE123456789");
    expect(app.tenantTaxNumber).toBe("12/345/67890");
    expect(await wrapper.vm.validate()).toBe(true);
  });

  it("refuses a malformed VAT ID, names the format and focuses the field", async () => {
    const wrapper = await mountInvoiceTab(invoiceApp());
    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    await vatId.setValue("123456789");

    expect(await wrapper.vm.validate()).toBe(false);
    await flushPromises();

    const message = wrapper.find(`#${vatId.attributes("aria-describedby")}`);
    expect(message.text()).toContain("zwei Buchstaben Länderkennung");
    expect(vatId.attributes("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(vatId.element);
  });

  it("trims the values on saving, also without leaving the field", async () => {
    const app = invoiceApp({ tenantVatId: " DE1 ", tenantTaxNumber: " 12 " });
    const wrapper = await mountInvoiceTab(app);

    expect(await wrapper.vm.validate()).toBe(true);
    expect(app.tenantVatId).toBe("DE1");
    expect(app.tenantTaxNumber).toBe("12");
  });

  it("takes any text as tax number", async () => {
    const wrapper = await mountInvoiceTab(invoiceApp());
    await wrapper
      .find("[data-test=tenant-tax-number]")
      .setValue("St.-Nr. 12/345/67890");

    expect(await wrapper.vm.validate()).toBe(true);
  });
});
