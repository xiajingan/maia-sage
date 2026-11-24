import { BindingPageCompleteInputSchema } from "maia-mud-client/schemas";
import { Check } from "typebox/value";

export const terminalBindingPath = "/wecom/terminal-binding";
export const terminalBindingReturnPath = `${terminalBindingPath}/return`;

export function readTerminalBindingReturn(search: string) {
  const params = new URLSearchParams(search);
  const data = { state: params.get("state"), code: params.get("code") };
  if (
    params.getAll("state").length === 1 &&
    params.getAll("code").length === 1 &&
    !params.has("error") &&
    Check(BindingPageCompleteInputSchema, data)
  )
    return data;
}
