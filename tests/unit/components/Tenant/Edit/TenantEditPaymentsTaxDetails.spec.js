import { describe, expect, it, vi } from "vitest";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiPaymentService", () => ({ default: {} }));

import TenantEditPayments from "@/components/Tenant/Edit/TenantEditPayments.vue";
import TenantOverview from "@/components/Tenant/TenantOverview.vue";

// The tenant's tax details as issuer of invoices (ECCdigital/tickets#1600).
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

// The form edits the app in place, as `TenantOverview.vue` hands it over.
function mountPayments(app) {
  return mountComponent(TenantEditPayments, {
    propsData: { tenant: { id: "t-1" }, apps: { invoice: app } },
    // Users and roles permitted to pay by invoice load from the API.
    stubs: { UserRoleSelector: true },
  });
}

function invoicePanel(wrapper) {
  return wrapper
    .findAllComponents({ name: "AppPanel" })
    .filter((p) => p.props("title") === "Rechnung")
    .at(0);
}

// The panel renders its fields once opened, as by a click on its header.
async function mountInvoiceTab(app) {
  const wrapper = mountPayments(app);
  await flushPromises();
  await invoicePanel(wrapper)
    .find(".v-expansion-panel-header")
    .trigger("click");
  await flushPromises();
  return wrapper;
}

function labelOf(wrapper, input) {
  return wrapper.find(`label[for="${input.attributes("id")}"]`).text();
}

function isOpen(wrapper) {
  return invoicePanel(wrapper)
    .find(".v-expansion-panel")
    .classes()
    .includes("v-expansion-panel--active");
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

  it("stores the values typed, without blanks at the edges, the VAT ID in capitals", async () => {
    const app = invoiceApp();
    const wrapper = await mountInvoiceTab(app);

    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    await vatId.trigger("focus");
    await vatId.setValue("  de123456789 ");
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

  it("opens the panel never opened and points to a malformed VAT ID", async () => {
    const wrapper = mountPayments(invoiceApp({ tenantVatId: "DE 123" }));
    await flushPromises();
    expect(wrapper.find("[data-test=tenant-vat-id]").exists()).toBe(false);

    expect(await wrapper.vm.validate()).toBe(false);
    await flushPromises();

    const vatId = wrapper.find("[data-test=tenant-vat-id]");
    expect(isOpen(wrapper)).toBe(true);
    expect(vatId.attributes("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(vatId.element);
  });

  it("opens the closed panel again for a malformed VAT ID", async () => {
    const wrapper = await mountInvoiceTab(invoiceApp());
    await wrapper.find("[data-test=tenant-vat-id]").setValue("123");
    await invoicePanel(wrapper)
      .find(".v-expansion-panel-header")
      .trigger("click");
    await flushPromises();
    expect(isOpen(wrapper)).toBe(false);

    expect(await wrapper.vm.validate()).toBe(false);
    await flushPromises();

    expect(isOpen(wrapper)).toBe(true);
    expect(
      wrapper.find("[data-test=tenant-vat-id]").attributes("aria-invalid")
    ).toBe("true");
  });

  it("trims the values on saving, also without leaving the field", async () => {
    const app = invoiceApp({ tenantVatId: " de1 ", tenantTaxNumber: " 12 " });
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

// Saving checks the VAT ID also from another tab: keep-alive keeps a
// malformed value typed in „Zahlungen“.
describe("TenantOverview, the VAT ID on saving from another tab", () => {
  const { validateTenantVatId } = TenantOverview.methods;

  function overview(tenantVatId) {
    const paymentsValidate = vi.fn().mockResolvedValue(false);
    const ctx = {
      apps: { invoice: invoiceApp({ tenantVatId }) },
      activeTab: 0,
      visibleTabs: [{ key: "general" }, { key: "web" }, { key: "payments" }],
      addToast: vi.fn(),
      $t: (key) => key,
      $nextTick: () => Promise.resolve(),
      validateActiveChild: paymentsValidate,
    };
    return { ctx, paymentsValidate };
  }

  it("passes a valid or empty VAT ID", async () => {
    for (const vatId of ["", "DE123456789", undefined]) {
      const { ctx } = overview(vatId);

      expect(await validateTenantVatId.call(ctx)).toBe(true);
      expect(ctx.activeTab).toBe(0);
    }
  });

  it("refuses a malformed VAT ID, says so and opens the tab „Zahlungen“", async () => {
    const { ctx, paymentsValidate } = overview("123456789");

    expect(await validateTenantVatId.call(ctx)).toBe(false);
    expect(ctx.activeTab).toBe(2);
    expect(paymentsValidate).toHaveBeenCalled();
    expect(ctx.addToast).toHaveBeenCalledWith({
      message: "tenant.taxDetails.vatIdInvalid",
      type: "error",
    });
  });
});
