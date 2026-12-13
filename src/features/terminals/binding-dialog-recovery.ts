import { Type, type Static } from "typebox";
import { Check } from "typebox/value";

const id = Type.String({ pattern: "^[1-9]\\d{0,18}$" });
const record = Type.Object({
  terminalId: id,
  instanceId: id,
  operationId: id,
  expiresAt: Type.String(),
  cursor: Type.Optional(Type.String()),
}, { additionalProperties: false });
export type BindingDialogRecovery = Static<typeof record>;

export function readBindingDialog(key: string): BindingDialogRecovery | undefined {
  try {
    const value: unknown = JSON.parse(globalThis.sessionStorage.getItem(key) ?? "null");
    if (Check(record, value) && Date.parse(value.expiresAt) > Date.now()) return value;
  } catch { /* The browser may have disabled session storage. */ }
}

export function saveBindingDialog(key: string, value?: BindingDialogRecovery) {
  try {
    if (value) globalThis.sessionStorage.setItem(key, JSON.stringify(value));
    else globalThis.sessionStorage.removeItem(key);
  } catch { /* The active dialog can still be used without storage. */ }
}
