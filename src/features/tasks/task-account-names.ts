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
  return useWorkAccountNames(
    props.controller,
    () => props.getNameConfig,
    () => {
      const accountIds = [...new Set(ids())];
      return accountIds.length ? { pageKey: "tasks", accountIds } : undefined;
    },
    () => Array.from(scope()?.querySelectorAll("ww-open-data") ?? []),
    undefined,
    mountKey,
  );
}

export function accountLabel(id: string, label?: string) {
  const name = label?.trim();
  if (
    !name ||
    name === id ||
    name === "企微账号 " + id ||
    name === "账号 " + id
  )
    return "账号名称暂不可用";
  return name;
}
