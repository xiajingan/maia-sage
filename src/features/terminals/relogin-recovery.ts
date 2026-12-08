import { shallowRef } from "vue";
import { Type, type Static } from "typebox";
import { Check } from "typebox/value";

const id = Type.String({ pattern: "^[1-9]\\d{0,18}$" });
const recovery = Type.Object({
  terminalId: id,
  instanceId: id,
  accountId: id,
  bindingVersion: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  operationId: id,
  expiresAt: Type.String(),
  verifyExisting: Type.Optional(Type.Literal(true)),
  cleanupObservedAfter: Type.Optional(Type.Integer({ minimum: 0 })),
}, { additionalProperties: false });
const schema = Type.Array(recovery);
export type ReloginRecovery = Static<typeof recovery>;

export function createReloginRecovery(storageKey: () => string | undefined) {
  const entries = shallowRef<ReloginRecovery[]>([]);
  const active = (entry: ReloginRecovery) => Date.parse(entry.expiresAt) > Date.now();

  function restore() {
    entries.value = [];
    const key = storageKey();
    if (!key) return;
    try {
      const saved: unknown = JSON.parse(globalThis.sessionStorage.getItem(key) ?? "null");
      if (Check(schema, saved)) entries.value = saved.filter(active);
    } catch { /* The browser may have disabled session storage. */ }
  }

  function save(terminalId: string, recovery?: ReloginRecovery) {
    const remaining = entries.value.filter((entry) => entry.terminalId !== terminalId && active(entry));
    entries.value = recovery && active(recovery) ? [...remaining, recovery] : remaining;
    const key = storageKey();
    if (!key) return;
    try {
      if (entries.value.length) globalThis.sessionStorage.setItem(key, JSON.stringify(entries.value));
      else globalThis.sessionStorage.removeItem(key);
    } catch { /* Preserve the validated operation reference for this visit. */ }
  }

  return { restore, save, get: (terminalId: string) => entries.value.find((entry) => entry.terminalId === terminalId && active(entry)) };
}
