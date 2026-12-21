import { beforeEach, describe, expect, it, vi } from "vitest";
import Vuex from "vuex";
import VueRouter from "vue-router";
import { createLocalVue } from "@vue/test-utils";
import { mountComponent } from "@tests/unit/support/mount";
import { flushPromises, serverError } from "@tests/unit/support/api";

vi.mock("@/services/api/ApiTenantService", () => ({
  default: { getTenants: vi.fn() },
}));
vi.mock("@/services/api/ApiReviewQueueService", () => ({
  default: { getReviewQueue: vi.fn() },
}));
vi.mock("@/services/api/ApiTenantApprovalQueueService", () => ({
  default: { getTenantApprovalQueue: vi.fn() },
}));
vi.mock("@/services/api/ApiReportService", () => ({
  default: { getReports: vi.fn() },
}));
vi.mock("@/services/api/ApiAuthService", () => ({
  default: { logout: vi.fn() },
}));
vi.mock("@/services/api/ApiClientService", () => ({
  default: { getAuthType: vi.fn() },
}));
vi.mock("@/services/KeycloakService", () => ({
  default: { logout: vi.fn() },
}));
// `user.js` reaches back into the store root for the current tenant, which
// makes the module circular; the double breaks the cycle for the spec.
vi.mock("@/store", () => ({
  default: { getters: { "tenants/currentTenantId": null } },
}));
vi.mock("@/components/NotificationDisplay", () => ({
  default: {
    name: "NotificationDisplay",
    render(h) {
      return h("div");
    },
  },
}));

import ApiTenantService from "@/services/api/ApiTenantService";
import ApiReviewQueueService from "@/services/api/ApiReviewQueueService";
import ApiTenantApprovalQueueService from "@/services/api/ApiTenantApprovalQueueService";
import ApiReportService from "@/services/api/ApiReportService";
import Navbar from "@/components/Navbar.vue";
import userModule from "@/store/modules/user";

const localVue = createLocalVue();
localVue.use(VueRouter);

// The entries the drawer shows without a current tenant.
const ROUTES = [
  "dashboard",
  "dataDashboard",
  "instances",
  "instance-tenants",
  "instance-review-queue",
  "instance-users",
  "rules",
  "settings",
].map((name) => ({ path: `/${name}`, name }));

const pageOfOne = (total) => ({
  items: total ? [{}] : [],
  total,
  page: 1,
  pageSize: 1,
});

let instanceOwner;

// The user module of the app, signed in as Ina: signing out empties it
// while the navbar is still on screen.
const signedInUser = () => ({
  ...userModule,
  state: () => ({
    data: {
      user: { firstName: "Ina" },
      permissions: { instanceOwner, tenants: [] },
    },
  }),
});

async function mountNavbar({ user } = {}) {
  const store = new Vuex.Store({
    modules: {
      user: user || {
        namespaced: true,
        state: { data: { permissions: { instanceOwner, tenants: [] } } },
        getters: {
          getUser: () => ({ firstName: "Ina" }),
          isAuthorized: () => () => true,
          declinedMembership: () => () => null,
        },
        actions: { delete: vi.fn() },
      },
      tenants: {
        namespaced: true,
        getters: { currentTenantId: () => null },
        actions: { select: vi.fn() },
      },
      toasts: { namespaced: true, actions: { add: vi.fn() } },
    },
  });
  const wrapper = mountComponent(Navbar, {
    localVue,
    store,
    router: new VueRouter({ routes: ROUTES }),
  });
  await flushPromises();
  return wrapper;
}

const badge = (wrapper) =>
  wrapper.find("[data-test='nav-badge-instance-review-queue']");

beforeEach(() => {
  vi.clearAllMocks();
  ApiTenantService.getTenants.mockResolvedValue({ data: [] });
  instanceOwner = true;
  ApiReviewQueueService.getReviewQueue.mockResolvedValue(pageOfOne(3));
  ApiTenantApprovalQueueService.getTenantApprovalQueue.mockResolvedValue(
    pageOfOne(2)
  );
  ApiReportService.getReports.mockResolvedValue([]);
});

describe("Navbar", () => {
  describe("the instance logo", () => {
    // A dark logo all but vanished on the dark app bar
    // (ECCdigital/tickets#276). The plate is light under .theme--dark and
    // transparent in the light theme, the one the logos are made for.
    it("sits on the logo plate", async () => {
      const wrapper = await mountNavbar();
      const logo = wrapper.find("img[alt='Smart City Booking']");

      expect(logo.attributes("src")).toBe("/app-logo.png");
      expect(logo.classes()).toContain("navbar-logo");
    });
  });

  // Signing out empties the store before the page is left, and the menu
  // threw on the missing user (ECCdigital/tickets#1770).
  describe("the profile menu", () => {
    async function openProfileMenu(wrapper) {
      await wrapper.find("[data-test='profile-menu']").trigger("click");
      await flushPromises();
    }
    const profileName = (wrapper) =>
      wrapper.find("[data-test='profile-name']").text();

    it("names the signed-in user", async () => {
      const wrapper = await mountNavbar({ user: signedInUser() });
      await openProfileMenu(wrapper);

      expect(profileName(wrapper)).toBe("Ina");
    });

    it("stays up when the stores are reset", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const wrapper = await mountNavbar({ user: signedInUser() });
      await openProfileMenu(wrapper);

      await wrapper.vm.$store.dispatch("user/reset");
      await wrapper.vm.$nextTick();

      expect(errors).not.toHaveBeenCalled();
      expect(profileName(wrapper)).toBe("User Name");
    });

    it("stays up when the user is deleted", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const wrapper = await mountNavbar({ user: signedInUser() });
      await openProfileMenu(wrapper);

      await wrapper.vm.$store.dispatch("user/delete");
      await wrapper.vm.$nextTick();

      expect(errors).not.toHaveBeenCalled();
      expect(profileName(wrapper)).toBe("User Name");
    });
  });

  describe("the badge of the Prüfliste", () => {
    it("counts every user with open reports once", async () => {
      const open = (id, targetUserId) => ({
        id,
        targetUserId,
        status: "open",
        reportedAt: 1,
      });
      ApiReportService.getReports.mockResolvedValue([
        open("a", "erika@example.de"),
        open("b", "erika@example.de"),
        open("c", "max@example.de"),
      ]);
      const wrapper = await mountNavbar();

      expect(ApiReportService.getReports).toHaveBeenCalledWith({
        status: "open",
      });
      expect(badge(wrapper).text()).toBe("7");
    });

    it("sums the counters of both registers", async () => {
      const wrapper = await mountNavbar();

      expect(ApiReviewQueueService.getReviewQueue).toHaveBeenCalledWith({
        page: 1,
        pageSize: 1,
      });
      expect(
        ApiTenantApprovalQueueService.getTenantApprovalQueue
      ).toHaveBeenCalledWith({ page: 1, pageSize: 1 });
      expect(badge(wrapper).text()).toBe("5");
    });

    it("shows no badge when nothing waits", async () => {
      ApiReviewQueueService.getReviewQueue.mockResolvedValue(pageOfOne(0));
      ApiTenantApprovalQueueService.getTenantApprovalQueue.mockResolvedValue(
        pageOfOne(0)
      );
      const wrapper = await mountNavbar();

      expect(badge(wrapper).exists()).toBe(false);
    });

    it("asks nothing for anyone but an instance owner", async () => {
      instanceOwner = false;
      const wrapper = await mountNavbar();

      expect(ApiReviewQueueService.getReviewQueue).not.toHaveBeenCalled();
      expect(
        ApiTenantApprovalQueueService.getTenantApprovalQueue
      ).not.toHaveBeenCalled();
      expect(badge(wrapper).exists()).toBe(false);
    });

    it("counts the register it could read when the other fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      ApiTenantApprovalQueueService.getTenantApprovalQueue.mockRejectedValue(
        serverError()
      );
      const wrapper = await mountNavbar();

      expect(badge(wrapper).text()).toBe("3");
    });
  });
});
