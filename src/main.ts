import { createApp } from "vue";
import { loadRuntimeConfig } from "./config";
import { createMudApi } from "./api/mud";
import { createSessionController } from "./auth/session";
import {
  readTerminalBindingReturn,
  terminalBindingPath,
  terminalBindingReturnPath,
  taskExecutionPath,
  legacyTaskExecutionPath,
  wecomAccountPath,
} from "./features/terminals/wecom-binding-route";
import "./styles/tokens.css";
import "./styles/workspace.css";

const styleNonce = document.querySelector<globalThis.HTMLMetaElement>(
  'meta[property="csp-nonce"]',
)?.nonce;
const styleCsp =
  styleNonce && /^[A-Za-z0-9_-]{24}$/.test(styleNonce)
    ? { nonce: styleNonce }
    : undefined;
async function primeVueOptions() {
  const [{ default: primeVue }, { maiaTheme }] = await Promise.all([
    import("primevue/config"), import("./ui/theme"),
  ]);
  return { primeVue, options: { theme: maiaTheme, csp: styleCsp } };
}
async function boot() {
  // The WeCom SDK signs the exact sidebar document path. Normalize in place
  // before creating a page session, including OAuth returns.
  if (location.pathname === "/account/exec")
    history.replaceState(history.state, "", taskExecutionPath + location.search + location.hash);
  const taskPath = location.pathname === taskExecutionPath ? taskExecutionPath :
    location.pathname === legacyTaskExecutionPath ? legacyTaskExecutionPath : undefined;
  const mobile = location.pathname === wecomAccountPath || taskPath !== undefined;
  if (mobile) {
    const [{ default: WecomMobileApp }, config] = await Promise.all([
      import("./features/terminals/WecomMobileApp.vue"),
      loadRuntimeConfig().catch(() => undefined),
    ]);
    createApp(WecomMobileApp, { api: config && createMudApi(config.apiBaseUrl) }).mount("#app");
    return;
  }
  const bindingReturn = location.pathname === terminalBindingReturnPath;
  const binding = bindingReturn || location.pathname === terminalBindingPath;
  const bindingAuthorization = bindingReturn
    ? readTerminalBindingReturn(location.search)
    : undefined;
  if (binding && (location.search || location.hash))
    history.replaceState(null, "", location.pathname);
  if (binding) {
    const [config, { default: WecomBindingForm }, theme] = await Promise.all([
      loadRuntimeConfig().catch(() => undefined),
      import("./features/terminals/WecomBindingForm.vue"), primeVueOptions(),
    ]);
    if (config) {
      createApp(WecomBindingForm, {
        api: createMudApi(config.apiBaseUrl),
        returned: bindingReturn,
        authorization: bindingAuthorization,
      }).use(theme.primeVue, theme.options).mount("#app");
    } else {
      const { default: App } = await import("./App.vue");
      createApp(App, { bootError: true }).use(theme.primeVue, theme.options).mount("#app");
    }
    return;
  }
  const isNameResult = location.pathname === "/wecom/name-context-result";
  const { handleNameResult, readNameReturn, clearNameReturn, prepareNameNavigation } =
    await import("./features/contacts/name-context");
  const nameReturn = isNameResult ? handleNameResult() : undefined;
  if (isNameResult && !nameReturn) {
    const { default: NameResultNotice } = await import("./features/contacts/NameResultNotice.vue");
    createApp(NameResultNotice).mount("#app");
    return;
  }
  if (nameReturn) history.replaceState(null, "", nameReturn.returnPath);
  const callback =
    location.pathname === "/auth/callback" ? location.href : undefined;
  if (callback) history.replaceState(null, "", "/");
  const [{ default: App }, theme, { businessReturnPath, createOidc }, { prepareAccountNames }] = await Promise.all([
    import("./App.vue"), primeVueOptions(), import("./auth/oidc"),
    import("./features/accounts/account-name-warmup"),
  ]);
  try {
    const config = await loadRuntimeConfig();
    const api = createMudApi(config.apiBaseUrl);
    const controller = createSessionController({
      oidc: createOidc(config),
      api,
    });
    createApp(App, {
      controller,
      api,
      wecomNamesEnabled: config.wecomNamesEnabled ?? false,
    })
      .use(theme.primeVue, theme.options)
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
    createApp(App, { bootError: true })
      .use(theme.primeVue, theme.options)
      .mount("#app");
  }
}
void boot();
