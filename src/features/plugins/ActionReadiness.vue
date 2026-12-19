<script setup lang="ts">
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

import { combineReadiness, stage, type ReadinessPage } from "./action-readiness";

const props = defineProps<{
  api: WorkApi;
  builtin?: keyof typeof stage | undefined;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  pluginId: string;
  pluginVersion: number;
  actionId: string;
  actionVersion: number;
}>();
const { busy, failure, result, read } = useWorkspaceRead<
  ReturnType<typeof combineReadiness>
>(props.session, props.workspaceId);
function refresh() {
  const { workspaceId, pluginId, actionId, actionVersion, pluginVersion } =
    props;
  return read(async (token, signal) => {
    const seen = new Set<string>();
    const pages: ReadinessPage[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await props.api.readiness(
        token,
        pluginId,
        { workspaceId, actionId, actionVersion, pluginVersion, cursor },
        signal,
      );
      pages.push(page);
      if (!page.nextCursor) return combineReadiness(pages, props.builtin);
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
    type="button"
    @click="refresh"
  >
    {{ busy ? "核对中…" : "核对已发布版本" }}
  </button>
  <small
    v-if="result"
    class="action-readiness"
    role="status"
  >
    <template v-if="!result.total">暂无可用终端，请先核对终端登记和插件使用范围。</template>
    <template v-else-if="builtin">
      <span v-if="builtin !== 'exit'">
        {{ stage[builtin] }} {{ result.ready }}/{{ result.total }}
      </span>
      <span v-if="builtin === 'bind' && result.ready">可由 Celt 启动企微，需本人完成登录。</span>
      <span v-if="builtin === 'send' && result.ready">提交时仍需核对授权会话和正文。</span>
      <span v-if="builtin === 'exit_preview' && result.ready">预览不会退出企微。</span>
      <span
        v-for="reason in result.waiting"
        :key="reason"
      >{{ reason }}</span>
      <span v-if="!result.waiting.length && result.ready < result.total">执行条件待核对，请刷新后重试。</span>
    </template>
    <template v-else>
      终端就绪 {{ result.ready }}/{{ result.total }}，待核对 {{ result.unknown }}
      <span v-if="result.ready < result.total">请检查终端在线状态、实装版本与操作授权。</span>
    </template>
  </small>
  <small
    v-else-if="failure"
    role="status"
  >暂时无法核对，请刷新插件后重试。</small>
</template>
<style scoped>
.action-readiness {
  display: grid;
  gap: 0.25rem;
  margin-block-start: 0.35rem;
}
</style>
