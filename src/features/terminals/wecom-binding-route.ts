import { BindingPageCompleteInputSchema, WecomAccountCompleteInputSchema } from "maia-mud-client/schemas";
import { Check } from "typebox/value";

export const terminalBindingPath = "/wecom/terminal-binding";
export const terminalBindingReturnPath = `${terminalBindingPath}/return`;
export const wecomAccountPath = "/account";
export const taskExecutionPath = "/account/exec/";
export const legacyTaskExecutionPath = "/task-execution";
const reloginAuthorizationKey = "sage.wecom-relogin.authorization";
const reloginAuthorizationTtl = 120_000;

export function wecomAuthorizationDestination(value: string) {
  const url = new URL(value);
  if (url.origin !== "https://open.weixin.qq.com" ||
      url.pathname !== "/connect/oauth2/authorize" || url.username || url.password)
    throw new Error("Invalid WeCom authorization URL");
  return url.href;
}

export function rememberReloginAuthorization(destination: string, intent: "relogin" | "rebind" = "relogin", round?: string) {
  const states = new URL(destination).searchParams.getAll("state");
  if (states.length !== 1 || !Check(WecomAccountCompleteInputSchema.properties.state, states[0]))
    throw new Error("Invalid WeCom relogin authorization state");
  globalThis.sessionStorage.setItem(reloginAuthorizationKey, `${states[0]}:${Date.now() + reloginAuthorizationTtl}:${intent}:${round ?? ""}`);
}

export function consumeReloginAuthorization(state: string) {
  return consumeAccountAuthorizationIntent(state)?.intent === "relogin";
}

export function consumeAccountAuthorizationIntent(state: string) {
  try {
    const [expected, expiresAt, intent = "relogin", round] = (globalThis.sessionStorage.getItem(reloginAuthorizationKey) ?? "").split(":");
    if (state !== expected) return;
    globalThis.sessionStorage.removeItem(reloginAuthorizationKey);
    const remaining = Number(expiresAt) - Date.now();
    if (remaining > 0 && remaining <= reloginAuthorizationTtl && (intent === "relogin" || intent === "rebind"))
      return { intent, round: round || undefined };
  } catch { return undefined; }
}

export function readWecomAccountEntry(search: string) {
  const params = new URLSearchParams(search);
  if (!["state", "code", "error", "error_description"].some((field) => params.has(field)))
    return { kind: "entry" } as const;
  const data = readAuthorization(params);
  return {
    kind: "return",
    authorization: Check(WecomAccountCompleteInputSchema, data) ? data : undefined,
  } as const;
}

export function readTerminalBindingReturn(search: string) {
  const data = readAuthorization(new URLSearchParams(search));
  if (Check(BindingPageCompleteInputSchema, data)) return data;
}

function readAuthorization(params: URLSearchParams) {
  if (
    params.getAll("state").length === 1 &&
    params.getAll("code").length === 1 &&
    !params.has("error") && !params.has("error_description")
  )
    return { state: params.get("state"), code: params.get("code") };
}
