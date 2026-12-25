import type { AutomationCatalogApi } from "../../api/automation-catalog";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { createSessionController } from "../../auth/session";

export function useOperationCatalog(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  list: AutomationCatalogApi["operations"],
  workspaceId: string,
) {
  const directory = useWorkspaceRead<Awaited<ReturnType<typeof list>>>(
    controller,
    workspaceId,
  );
  return {
    ...directory,
    refresh: () =>
      directory.read((token, signal) =>
        list(token, workspaceId, signal),
      ),
  };
}
