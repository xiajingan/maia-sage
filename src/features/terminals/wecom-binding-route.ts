import { BindingPageCompleteInputSchema, WecomAccountCompleteInputSchema } from "maia-mud-client/schemas";
import { Check } from "typebox/value";

export const terminalBindingPath = "/wecom/terminal-binding";
export const terminalBindingReturnPath = `${terminalBindingPath}/return`;
export const wecomAccountPath = "/account";

export function wecomAuthorizationDestination(value: string) {
  const url = new URL(value);
  if (url.origin !== "https://open.weixin.qq.com" ||
      url.pathname !== "/connect/oauth2/authorize" || url.username || url.password)
    throw new Error("Invalid WeCom authorization URL");
  return url.href;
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
