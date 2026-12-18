import ApiAuthService from "@/services/api/ApiAuthService";
import ToastService from "@/services/ToastService";
import store from "@/store/index";
import { checkSessionFor } from "@/services/auth/checkedNavigation";
import {
  endAdminSession,
  isSessionExpiredError,
} from "@/services/auth/sessionSync";
import { isBffAuthMode } from "@/services/auth/authMode";

export async function requiresAuth({ to, next }) {
  if (!to.meta.requiresAuth) return next();
  try {
    const response = await checkSessionFor(to.fullPath, () =>
      ApiAuthService.me()
    );
    await store.dispatch("user/update", response.data);
    next();
  } catch (error) {
    // A public entry is opened by visitors who never signed in: they are led
    // to the login like everyone else, without an expired-session error. The
    // stored user tells them from a person whose session expired.
    const expiredAtPublicEntry =
      store.getters["user/isLoggedIn"] && isSessionExpiredError(error);
    if (!to.meta.publicEntry || expiredAtPublicEntry) {
      await store.dispatch(
        "toasts/add",
        ToastService.createToast("session.expired", "error")
      );
    }
    if (isBffAuthMode()) {
      await endAdminSession({ redirect: true, next: to.fullPath });
      next(false);
      return;
    }
    await store.dispatch("user/delete");
    next({ name: "login", query: { next: to.fullPath } });
  }
}
