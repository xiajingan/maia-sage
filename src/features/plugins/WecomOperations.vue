<script setup lang="ts">
import Button from "primevue/button";
import {  onMounted, useTemplateRef } from "vue";
import type { PluginApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { withPaginationFocus } from "../../ui/pagination-focus";

import { useWecomOperations } from "./wecom-operations";
import WorkOperations from "./WorkOperations.vue";
import "./plugin-catalog.css";

const props = defineProps<{
  list: PluginApi["listWecomPluginOperations"];
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  instanceId: string;
  returnOperationId?: string;
}>();
defineEmits<{
  source: [event: globalThis.MouseEvent, path: string, itemId: string];
}>();
const { result, busy, failure, refresh } = useWecomOperations(
  props.session,
  props.list,
  props.workspaceId,
  props.instanceId,
);
const panel = useTemplateRef("panel");
onMounted(() => props.returnOperationId
  ? withPaginationFocus(refresh, () => panel.value, props.returnOperationId)
  : refresh());
function retry() {
  return withPaginationFocus(refresh, () => panel.value, "operation-retry");
}
</script>

<template>
  <section
    ref="panel"
    class="panel feature-section plugin-operation-section"
    aria-labelledby="wecom-operations-title"
    tabindex="-1"
    :aria-busy="busy"
  >
    <div class="panel-heading">
      <h2 id="wecom-operations-title">
        可用 Operation
      </h2>
    </div>
    <div class="notice">
      <div v-if="busy">
        <p role="status">
          正在读取可用 Operation…
        </p>
        <div
          class="skeleton"
          aria-hidden="true"
        />
      </div>
      <p
        v-else-if="failure === 'denied'"
        role="alert"
      >
        当前无权查看此企微接入的 Operation。
      </p>
      <template v-else-if="failure === 'unavailable'">
        <p role="alert">
          暂时无法读取可用 Operation。
        </p>
        <Button
          label="重试读取 Operation"
          outlined
          data-list-action="operation-retry"
          @click="retry"
        />
      </template>
      <template v-else-if="result">
        <p
          v-if="!result.items.length"
          role="status"
        >
          此企微接入暂无获准使用的 Operation。
        </p>
        <template v-else>
          <p class="muted">
            核对当前企微接入可使用的操作定义和适用条件。实际执行资格以终端状态为准。
          </p>
          <WorkOperations :items="result.items" />
        </template>
      </template>
    </div>
  </section>
</template>
