import Vue from "vue";
import App from "./App.vue";
import router from "./router";
import store from "./store";
import axios from "axios";
import i18n from "./language/index";
import VueAxios from "vue-axios";
import vuetify from "@/plugins/vuetify";
import ApiClientService from "./services/api/ApiClientService";
import ApiInstanceService from "@/services/api/ApiInstanceService";
import ApiAuthService from "@/services/api/ApiAuthService";
import { isBffAuthMode } from "@/services/auth/authMode";
import {
  endAdminSession,
  isAdminLoginPath,
  isPublicAuthPath,
  isSessionExpiredError,
  isSilentSsoCheckSpent,
  leaveInternalPageForLogin,
  needsNoSignIn,
  spendSilentSsoCheck,
  stripBasePath,
  subscribeSessionEnded,
} from "@/services/auth/sessionSync";
import "vuetify/dist/vuetify.min.css";
import { mapActions } from "vuex";
import VueTheMask from "vue-the-mask";

import "@/scss/main.scss";
import FormatService from "@/services/FormatService";
import { reportBrowserErrors } from "@/services/browserErrors";

window._ = require("lodash");
window.ApiClient = ApiClientService;

Vue.config.productionTip = false;
// Browser errors to the BFF's `browser-errors`; nothing in direct mode.
reportBrowserErrors({ Vue, router });
Vue.use(VueAxios, axios);
Vue.use(VueTheMask);

Vue.filter("currency", (number, currency, locale) => {
  return FormatService.currency(number, currency, locale);
});

Vue.filter("date", (date, dateStyle, locale) => {
  if (!_.isNil(date)) {
    return FormatService.date(date, dateStyle, locale);
  }
  return date;
});

Vue.filter("time", (time, timeStyle, locale) => {
  return FormatService.time(time, timeStyle, locale);
});

/**
 * The image is built with a placeholder, which the container replaces when it
 * starts. The minifier would turn a bare `=== "true"` into a fixed `false`.
 */
function isSilentSsoEnabled() {
  return (
    String(process.env.VUE_APP_SILENT_SSO_ENABLED).trim() === "true" &&
    !needsNoSignIn()
  );
}

/**
 * @returns {Promise<boolean|undefined>} `true` when the page is left for the
 *   silent check: nothing may mount then, or the router guard, which finds no
 *   session either, replaces the check by the login
 */
async function bootstrap() {
  try {
    const instanceData = await ApiInstanceService.getPublicInstance();
    await store.dispatch("instance/update", instanceData);
  } catch (error) {
    console.error("Failed to load instance:", error);
  }

  const isLoginRoute = isAdminLoginPath();
  const isPublicRoute = isPublicAuthPath();

  if (isBffAuthMode()) {
    // Skip cookie restore on public auth pages — a cold /auth/me 401 must not
    // bounce /register (and similar) to login via the response interceptor.
    if (!isPublicRoute) {
      return (await restoreBffSession()) === "silent-check";
    }
  } else {
    const authType = localStorage.getItem("authType");

    if (authType === "keycloak" && !isLoginRoute) {
      await restoreKeycloakSession();
    } else if (
      !isLoginRoute &&
      !ApiAuthService.isAuthenticated() &&
      isSilentSsoEnabled()
    ) {
      await trySilentSsoCheck();
    }
    await endExpiredDirectSessionAtRoot();

    if (isLoginRoute) {
      localStorage.removeItem("authType");
    }
  }
}

/**
 * For internal pages, which need a session.
 * @returns {Promise<"ok"|"ended"|"silent-check">}
 * - ok: cookie session valid
 * - ended: redirected to login
 * - silent-check: left for Keycloak, which may know a session
 */
async function restoreBffSession() {
  const signedInBefore = isUserStored();
  let noSession = false;
  try {
    const response = await ApiAuthService.me();
    if (response?.data) {
      await store.dispatch("user/update", response.data);
      return "ok";
    }
  } catch (error) {
    // invalid / missing cookies — interceptor may already have redirected
    noSession = isSessionExpiredError(error);
    if (!noSession) {
      console.error("Failed to check the session:", error);
    }
  }

  // The stored user stays until the check is back: without a session in
  // Keycloak the login then still says that the session expired.
  if (noSession && startBffSilentSso()) return "silent-check";

  ApiClientService.clearTokens();
  try {
    await store.dispatch("user/delete");
  } catch {
    // ignore
  }

  await endAdminSession({
    redirect: true,
    expired: signedInBefore && noSession,
  });
  return "ended";
}

/**
 * The user outlives a browser restart in the local storage and goes with the
 * end of the session, so at the start it tells an expired session from a
 * visitor who never signed in.
 */
function isUserStored() {
  return !!store.getters["user/getUser"];
}

/**
 * Direct mode asks for the session in the router guard, but the app root leads
 * to the login past it. An expired session is therefore ended here.
 */
async function endExpiredDirectSessionAtRoot() {
  if (stripBasePath(window.location.pathname) !== "/" || !isUserStored()) {
    return;
  }
  try {
    await ApiAuthService.me();
  } catch (error) {
    if (!isSessionExpiredError(error)) {
      console.error("Failed to check the session:", error);
      return;
    }
    await store.dispatch("user/delete");
    leaveInternalPageForLogin({ expired: true });
  }
}

function isKeycloakActive() {
  const instance = store.getters["instance/instance"];
  return (instance?.applications || []).some(
    (app) => app.id === "keycloak" && app.active
  );
}

/** @returns {boolean} Whether the page is left for the silent check */
function startBffSilentSso() {
  if (!isSilentSsoEnabled() || !isKeycloakActive() || isSilentSsoCheckSpent()) {
    return false;
  }
  if (!spendSilentSsoCheck()) return false;
  ApiAuthService.startSilentSso(
    window.location.pathname + window.location.search
  );
  return true;
}

async function restoreKeycloakSession() {
  const instance = store.getters["instance/instance"];
  const ssoConfig = instance?.applications?.find(
    (app) => app.id === "keycloak" && app.active
  );

  if (!ssoConfig) {
    localStorage.removeItem("authType");
    ApiClientService.clearTokens();
    return;
  }

  ApiClientService.setKeycloakRestoring(true);

  try {
    const result = await ApiAuthService.silentSsoCheck(ssoConfig);
    if (result) {
      await store.dispatch("user/update", {
        user: result.user,
        permissions: result.permissions,
      });
    } else {
      localStorage.removeItem("authType");
      ApiClientService.clearTokens();
    }
  } catch (error) {
    console.warn(
      "Keycloak session restore failed, continuing without SSO:",
      error
    );
    localStorage.removeItem("authType");
    ApiClientService.clearTokens();
  } finally {
    ApiClientService.setKeycloakRestoring(false);
  }
}

async function trySilentSsoCheck() {
  const instance = store.getters["instance/instance"];
  const ssoConfig = instance?.applications?.find(
    (app) => app.id === "keycloak" && app.active
  );

  if (!ssoConfig) return;

  try {
    const result = await Promise.race([
      ApiAuthService.silentSsoCheck(ssoConfig),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("SSO check timeout")), 5000)
      ),
    ]);
    if (result) {
      await store.dispatch("user/update", {
        user: result.user,
        permissions: result.permissions,
      });
    }
  } catch (error) {
    console.warn(
      "Bootstrap: Silent SSO check failed, continuing without SSO:",
      error
    );
  }
}

function setupBffSessionWatch() {
  if (!isBffAuthMode()) return;

  let checking = false;

  const forceEnd = () => {
    endAdminSession({ redirect: true });
  };

  const hasClientSession = () =>
    ApiAuthService.isAuthenticated() || !!store.getters["user/getUser"];

  const revalidate = async () => {
    if (checking) return;
    if (isPublicAuthPath()) return;
    if (!hasClientSession()) return;

    checking = true;
    try {
      await ApiAuthService.me();
    } catch (error) {
      if (error?.response?.status === 401) {
        forceEnd();
      }
    } finally {
      checking = false;
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      revalidate();
    }
  });
  window.addEventListener("focus", revalidate);

  // Catch cookie deletion / expiry while the tab stays open
  const pollMs = 15000;
  setInterval(revalidate, pollMs);

  subscribeSessionEnded(forceEnd);
}

bootstrap()
  .catch((error) => {
    console.error("Bootstrap failed, mounting app anyway:", error);
  })
  .then((leaving) => {
    if (leaving) return;
    setupBffSessionWatch();

    new Vue({
      router,
      store,
      i18n,
      vuetify,
      render: (h) => h(App),

      created() {
        this.initializeTheme();
      },
      mounted() {
        this.loadUsersnap();
      },
      methods: {
        ...mapActions({
          initDarkMode: "theme/initDarkMode",
        }),
        loadUsersnap() {
          window.onUsersnapLoad = function (api) {
            api.init();
          };
          const script = document.createElement("script");
          script.defer = true;
          script.src = `https://widget.usersnap.com/load/${process.env.VUE_APP_USERSNAP_API_KEY}?onload=onUsersnapLoad`;
          document.getElementsByTagName("head")[0].appendChild(script);
        },
        initializeTheme() {
          this.initDarkMode().then((isDarkMode) => {
            this.$vuetify.theme.dark = isDarkMode;
          });
        },
      },
    }).$mount("#app");
  });
