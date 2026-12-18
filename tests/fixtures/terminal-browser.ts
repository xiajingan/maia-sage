/* eslint-disable vue/one-component-per-file */
import { createApp } from "vue";
import PrimeVue from "primevue/config";
import { maiaTheme } from "../../src/ui/theme";
import App from "../../src/App.vue";
import { createMudApi } from "../../src/api/mud";
import { createSessionController } from "../../src/auth/session";
import WecomBindingForm from "../../src/features/terminals/WecomBindingForm.vue";
import WecomAccountPage from "../../src/features/terminals/WecomAccountPage.vue";
import {
  readTerminalBindingReturn,
  readWecomAccountEntry,
  terminalBindingPath,
  terminalBindingReturnPath,
  wecomAccountPath,
} from "../../src/features/terminals/wecom-binding-route";
import "../../src/styles/tokens.css";
import "../../src/styles/workspace.css";

const api = createMudApi(window.location.origin);
// This fixture advances terminal timers past five minutes; auth expiry has its own suite.
const authNow = Date.now();
const controller = createSessionController({
  now: () => authNow,
  oidc: {
    signIn: async () => {},
    callback: async () => ({
      subject: document.getElementById("app")?.dataset.fixtureUser ?? "2",
      expiresAt: authNow + 300_000,
      accessToken: "browser-fixture",
      idToken: "browser-fixture",
    }),
    clear: () => {},
  },
  api,
});
const returned = window.location.pathname === terminalBindingReturnPath;
if (window.location.pathname === wecomAccountPath) {
  const entry = readWecomAccountEntry(window.location.search);
  window.history.replaceState(null, "", wecomAccountPath);
  createApp(WecomAccountPage, { api, entry }).mount("#app");
} else if (returned || window.location.pathname === terminalBindingPath) {
  const authorization = returned
    ? readTerminalBindingReturn(window.location.search)
    : undefined;
  window.history.replaceState(null, "", window.location.pathname);
  createApp(WecomBindingForm, { api, returned, authorization }).mount("#app");
} else {
  const nonce = document.querySelector<globalThis.HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce;
  createApp(App, { controller, api })
    .use(PrimeVue, { theme: maiaTheme, csp: { nonce } })
    .mount("#app");
  if (window.location.search !== "?signed-out")
    void controller.callback("browser-fixture");
}
