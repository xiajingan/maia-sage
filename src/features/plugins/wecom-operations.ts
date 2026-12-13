import type { PluginApi } from "../../api/mud";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { createSessionController } from "../../auth/session";

export function useWecomOperations(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  list: PluginApi["listWecomPluginOperations"],
  workspaceId: string,
  instanceId: string,
) {
  const directory = useWorkspaceRead<Awaited<ReturnType<typeof list>>>(
    controller,
    workspaceId,
  );
  return {
    ...directory,
    refresh: () =>
      directory.read((token, signal) =>
        list(token, workspaceId, instanceId, signal),
      ),
  };
}
