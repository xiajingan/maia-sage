import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { preloadWebNameSdk } from "../contacts/wecom-sdk";

export async function prepareAccountNames(
  controller: ReturnType<typeof createSessionController>,
  api: AccountResourceApi,
) {
  const { session } = controller.state;
  if (!session || globalThis.location.pathname === `/workspaces/${session.rootWorkspace.id}/accounts`)
    return;
  const prepared = await controller.withBackgroundAccess(async (token, signal) => {
    const { items } = await api.listAccounts(token, undefined, signal);
    if (signal.aborted || !items.some((account) => account.channel === "wecom" && account.terminal))
      return false;
    return api.prepareWorkAccountNames(token, items.map((account) => account.accountId), signal);
  });
  const { phase } = controller.state;
  if (prepared && controller.state.session === session && (phase === "ready" || phase === "degraded"))
    preloadWebNameSdk();
}
