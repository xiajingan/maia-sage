<script setup lang="ts">
import { ref, onMounted, onScopeDispose } from "vue";
import type { ExecutionApi } from "../../api/execution-tasks";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
const props = defineProps<{
  execution: ExecutionApi;
  taskId: string;
  workspaceId: string;
  controller: ReturnType<typeof createSessionController>;
}>();
const emit = defineEmits<{ refresh: [] }>();
const preview = useWorkspaceRead<
  Awaited<ReturnType<ExecutionApi["previewCancellation"]>>
>(props.controller, props.workspaceId);
const confirming = ref(false);
const busy = ref(false);
const message = ref("");
const request = new globalThis.AbortController();
const { signal } = request;
onScopeDispose(() => request.abort());
function load() {
  return preview.read((token, signal) =>
    props.execution.previewCancellation(token, props.taskId, signal),
  );
}
onMounted(() => void load());
async function cancel() {
  const expected = preview.result.value;
  if (
    !expected ||
    busy.value ||
    !confirming.value ||
    props.controller.state.session?.rootWorkspace.id !== props.workspaceId
  )
    return;
  busy.value = true;
  message.value = "";
  try {
    const result = await props.controller.withAccess(signal, (token) =>
      props.execution.cancel(token, props.taskId, expected, signal),
    );
    if (signal.aborted) return;
    if (!result) throw new ApiFailure(0);
    message.value =
      result.status === "cancelled"
        ? "任务已取消。"
        : result.status === "expired"
          ? "任务已到期。"
          : "任务已完成。";
    preview.clear();
    confirming.value = false;
  } catch (error) {
    if (signal.aborted) return;
    if (error instanceof ApiFailure && error.status === 409) {
      message.value = "任务或草稿已变化，请重新核对。";
      await load();
    } else {
      confirming.value = false;
      preview.clear();
      message.value =
        error instanceof ApiFailure && [401, 403, 404].includes(error.status)
          ? "当前无权取消此任务。"
          : "取消结果待核对，请刷新任务状态。";
    }
  } finally {
    busy.value = false;
    if (!signal.aborted) emit("refresh");
  }
}
</script>
<template>
  <p
    v-if="message"
    role="status"
  >
    {{ message }}
  </p>
  <button
    v-if="preview.failure.value === 'unavailable'"
    @click="load"
  >
    重试读取取消影响
  </button>
  <template v-if="preview.result.value">
    <button
      v-if="!confirming"
      @click="confirming = true"
    >
      取消任务
    </button>
    <div
      v-else
      class="asset-panel warning"
      role="group"
      aria-label="核对取消影响"
    >
      <p>
        取消将结束所有未完成的客户，删除
        {{
          preview.result.value.draftCount
        }}
        份未提交的草稿。已提交的记录会保留。此操作无法撤销。
      </p>
      <div class="actions">
        <button
          :disabled="busy"
          @click="
            confirming = false;
            message = '';
          "
        >
          保留任务
        </button>
        <button
          :disabled="busy"
          @click="cancel"
        >
          {{ busy ? "正在取消…" : "确认取消任务" }}
        </button>
      </div>
    </div>
  </template>
</template>
