import { createApp } from "vue";
import PrimeVue from "primevue/config";
import { maiaTheme } from "./ui/theme";
import App from "./App.vue";
import { loadRuntimeConfig } from "./config";
import { businessReturnPath, createOidc } from "./auth/oidc";
import { createMudApi } from "./api/mud";
import { createSessionController } from "./auth/session";
import { prepareAccountNames } from "./features/accounts/account-name-warmup";
import WecomBindingForm from "./features/terminals/WecomBindingForm.vue";
import WecomAccountPage from "./features/terminals/WecomAccountPage.vue";
import TaskExecutionPage from "./features/tasks/TaskExecutionPage.vue";
import NameResultNotice from "./features/contacts/NameResultNotice.vue";
import {
  readTerminalBindingReturn,
  readWecomAccountEntry,
  terminalBindingPath,
  terminalBindingReturnPath,
  taskExecutionPath,
  legacyTaskExecutionPath,
  wecomAccountPath,
} from "./features/terminals/wecom-binding-route";
import {
  handleNameResult,
  readNameReturn,
  clearNameReturn,
  prepareNameNavigation,
} from "./features/contacts/name-context";
import "./styles/tokens.css";
import "./styles/workspace.css";

const styleNonce = document.querySelector<globalThis.HTMLMetaElement>(
  'meta[property="csp-nonce"]',
)?.nonce;
const styleCsp =
  styleNonce && /^[A-Za-z0-9_-]{24}$/.test(styleNonce)
    ? { nonce: styleNonce }
    : undefined;
async function boot() {
  const taskPath = location.pathname === taskExecutionPath ? taskExecutionPath :
    location.pathname === legacyTaskExecutionPath ? legacyTaskExecutionPath : undefined;
  const accountEntry = location.pathname === wecomAccountPath || taskPath
    ? readWecomAccountEntry(location.search) : undefined;
  const bindingReturn = location.pathname === terminalBindingReturnPath;
  const binding = bindingReturn || location.pathname === terminalBindingPath;
  const bindingAuthorization = bindingReturn
    ? readTerminalBindingReturn(location.search)
    : undefined;
  if ((accountEntry || binding) && (location.search || location.hash))
    history.replaceState(null, "", location.pathname);
  const isNameResult = location.pathname === "/wecom/name-context-result";
  const nameReturn = isNameResult ? handleNameResult() : undefined;
  if (isNameResult && !nameReturn) {
    createApp(NameResultNotice).mount("#app");
    return;
  }
  if (nameReturn) history.replaceState(null, "", nameReturn.returnPath);
  const callback =
    location.pathname === "/auth/callback" ? location.href : undefined;
  if (callback) history.replaceState(null, "", "/");
  try {
    const config = await loadRuntimeConfig();
    const api = createMudApi(config.apiBaseUrl);
    if (taskPath && accountEntry) {
      createApp(TaskExecutionPage, { api, entry: accountEntry, taskPath, verifiedVersions: config.wecomWindowsDraftVersions })
        .use(PrimeVue, { theme: maiaTheme, csp: styleCsp }).mount("#app");
      return;
    }
    if (accountEntry) {
      createApp(WecomAccountPage, { api, entry: accountEntry })
        .use(PrimeVue, { theme: maiaTheme, csp: styleCsp })
        .mount("#app");
      return;
    }
    if (binding) {
      createApp(WecomBindingForm, {
        api,
        returned: bindingReturn,
        authorization: bindingAuthorization,
      })
        .use(PrimeVue, { theme: maiaTheme, csp: styleCsp })
        .mount("#app");
      return;
    }
    const controller = createSessionController({
      oidc: createOidc(config),
      api,
    });
    createApp(App, {
      controller,
      api,
      wecomNamesEnabled: config.wecomNamesEnabled ?? false,
    })
      .use(PrimeVue, { theme: maiaTheme, csp: styleCsp })
      .mount("#app");
    window.addEventListener("pagehide", () => {
      prepareNameNavigation();
      controller.dispose();
    });
    if (callback) {
      const target = businessReturnPath(
        await controller.callback(callback),
        location.origin,
      );
      if (!controller.state.session) clearNameReturn();
      if (target) {
        history.replaceState(null, "", target);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
      if (config.wecomNamesEnabled) void prepareAccountNames(controller, api);
    } else {
      const saved = readNameReturn();
      if (saved && !("kind" in saved) && saved.returnPath !== location.pathname)
        clearNameReturn();
      // Exactly one top-level attempt per ordinary boot. Callback errors never re-enter it.
      await controller.signIn(true, { sameSessionOnly: true });
      if (controller.state.phase !== "authenticating") clearNameReturn();
    }
  } catch {
    if (taskPath && accountEntry) {
      createApp(TaskExecutionPage, { entry: accountEntry, taskPath }).use(PrimeVue, { theme: maiaTheme, csp: styleCsp }).mount("#app");
      return;
    }
    if (accountEntry) {
      createApp(WecomAccountPage, { entry: accountEntry })
        .use(PrimeVue, { theme: maiaTheme, csp: styleCsp })
        .mount("#app");
      return;
    }
    createApp(App, { bootError: true })
      .use(PrimeVue, { theme: maiaTheme, csp: styleCsp })
      .mount("#app");
  }
}
void boot();
