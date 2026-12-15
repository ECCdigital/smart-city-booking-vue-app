import ApiAuthService from "@/services/api/ApiAuthService";
import ToastService from "@/services/ToastService";
import store from "@/store/index";
import { endAdminSession } from "@/services/auth/sessionSync";
import { isBffAuthMode } from "@/services/auth/authMode";

/**
 * Whether the login says that the session expired when the route asks for it.
 * A public entry is opened by visitors who never signed in: they are led to
 * the login like everyone else, without an expired-session error.
 */
export function tellsExpiredSession(route) {
  return !!route.meta.requiresAuth && !route.meta.publicEntry;
}

export async function requiresAuth({ to, next }) {
  if (!to.meta.requiresAuth) return next();
  try {
    const response = await ApiAuthService.me();
    await store.dispatch("user/update", response.data);
    next();
  } catch {
    const expired = tellsExpiredSession(to);
    if (expired) {
      await store.dispatch(
        "toasts/add",
        ToastService.createToast("session.expired", "error")
      );
    }
    if (isBffAuthMode()) {
      await endAdminSession({ redirect: true, next: to.fullPath, expired });
      next(false);
      return;
    }
    await store.dispatch("user/delete");
    next({ name: "login", query: { next: to.fullPath } });
  }
}
