<script setup lang="ts">
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

const props = defineProps<{
  api: WorkApi;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  pluginId: string;
  pluginVersion: number;
  actionId: string;
  actionVersion: number;
}>();
const { busy, failure, result, read } = useWorkspaceRead<
  Awaited<ReturnType<WorkApi["readiness"]>>
>(props.session, props.workspaceId);
function refresh() {
  const { workspaceId, pluginId, actionId, actionVersion, pluginVersion } =
    props;
  return read(async (token, signal) => {
    const seen = new Set<string>();
    const counts = { total: 0, ready: 0, unknown: 0 };
    let cursor: string | undefined;
    for (;;) {
      const page = await props.api.readiness(
        token,
        pluginId,
        { workspaceId, actionId, actionVersion, pluginVersion, cursor },
        signal,
      );
      counts.total += page.total;
      counts.ready += page.ready;
      counts.unknown += page.unknown;
      if (!page.nextCursor) return { ...counts, nextCursor: null };
      cursor = page.nextCursor;
      if (seen.has(cursor) || signal.aborted)
        throw new Error("无法读取终端状态");
      seen.add(cursor);
    }
  });
}
</script>
<template>
  <button
    class="text-action"
    :disabled="busy"
    @click="refresh"
  >
    {{ busy ? "核对中…" : "核对已发布版本" }}
  </button>
  <small
    v-if="result"
    role="status"
  >终端就绪 {{ result.ready }}/{{ result.total }}，待核对
    {{ result.unknown }}</small>
  <small
    v-else-if="failure"
    role="status"
  >暂时无法核对，请刷新插件后重试。</small>
</template>
