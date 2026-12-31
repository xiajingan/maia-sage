import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkAccountNames } from "../contacts/work-account-names";

export function useTaskAccountNames(
  props: {
    controller: ReturnType<typeof createSessionController>;
    getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  },
  ids: () => string[],
  scope: () => HTMLElement | null,
  mountKey?: () => string,
) {
  // These numbers only distinguish choices during the current visit. The
  // protected name component is the only source of an account's real name.
  const positions = new Map<string, number>();
  const names = useWorkAccountNames(
    props.controller,
    () => props.getNameConfig,
    () => {
      const accountIds = [...new Set(ids())];
      for (const id of accountIds)
        if (!positions.has(id)) positions.set(id, positions.size + 1);
      return accountIds.length ? { pageKey: "tasks", accountIds } : undefined;
    },
    () => Array.from(scope()?.querySelectorAll("ww-open-data") ?? []),
    undefined,
    mountKey,
  );
  return {
    ...names,
    fallback: (id: string) =>
      positions.has(id) ? `企微账号 ${positions.get(id)}` : "账号名称暂不可用",
    missing: () =>
      !!names.config.value && ids().some((id) => !names.reference(id)),
  };
}
