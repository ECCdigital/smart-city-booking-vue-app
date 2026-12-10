import { describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises } from "@tests/unit/support/api";
import { dialogButton } from "@tests/unit/support/dialog";
import toasts from "@/store/modules/toasts";

vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": "tenant-1" } },
}));
vi.mock("@/services/api/ApiBookingService", () => ({
  default: { rejectWithdrawal: vi.fn() },
}));
vi.mock("@/services/api/ApiGroupBookingService", () => ({
  default: { acceptWithdrawal: vi.fn(), rejectWithdrawal: vi.fn() },
}));

import WithdrawalRequestBox from "@/components/Booking/WithdrawalRequestBox.vue";
import ApiGroupBookingService from "@/services/api/ApiGroupBookingService";

/**
 * The box of a series' open withdrawal requests (ticket 1559): its
 * acceptance names the requests the staff saw, so that one sent again
 * meanwhile is not taken over unseen.
 */
describe("WithdrawalRequestBox", () => {
  it("accepts the requests of a series, naming the ones it shows", async () => {
    ApiGroupBookingService.acceptWithdrawal.mockResolvedValue({});
    const store = new Vuex.Store({ modules: { toasts } });
    const wrapper = mountComponent(WithdrawalRequestBox, {
      store,
      propsData: {
        request: {
          id: "h-1",
          timeCreated: null,
          refundMethod: "ORIGINAL_PAYMENT",
          ibanMasked: "",
          message: "",
          paid: true,
          count: 2,
          ids: ["h-1", "h-2"],
        },
        groupBookingId: "G-1",
        series: true,
        canDecide: true,
      },
    });

    await wrapper.find(".withdrawal-request-box__accept").trigger("click");
    await wrapper.vm.$nextTick();
    dialogButton("Annehmen").click();
    await flushPromises();

    expect(ApiGroupBookingService.acceptWithdrawal).toHaveBeenCalledWith(
      "G-1",
      ["h-1", "h-2"]
    );
    expect(wrapper.emitted("decided")).toHaveLength(1);
  });
});
