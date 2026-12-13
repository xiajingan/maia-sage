<script setup lang="ts">
import Button from "primevue/button";
import { computed, onMounted } from "vue";
import type { PluginApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { pluginVersionPath } from "./plugin-route";
import { useWecomOperations } from "./wecom-operations";
import OperationDefinition from "./OperationDefinition.vue";
import "./plugin-catalog.css";

const props = defineProps<{
  list: PluginApi["listWecomPluginOperations"];
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  instanceId: string;
}>();
const emit = defineEmits<{
  source: [event: globalThis.MouseEvent, path: string];
}>();
const { result, busy, failure, refresh } = useWecomOperations(
  props.session,
  props.list,
  props.workspaceId,
  props.instanceId,
);
const rows = computed(() => result.value?.items.map(operation => ({
  operation,
  source: `${operation.pluginId} · v${operation.pluginVersion}`,
  href: pluginVersionPath(props.workspaceId, operation.pluginId, operation.pluginVersion),
})));
onMounted(refresh);
</script>

<template>
  <section
    class="panel feature-section plugin-operation-section"
    aria-labelledby="wecom-operations-title"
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
          @click="refresh"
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
          <ul class="plugin-operations">
            <li
              v-for="{ operation, source, href } in rows"
              :key="`${href}:${operation.id}:${operation.version}`"
            >
              <OperationDefinition
                :operation="operation"
                :source="source"
              >
                <a
                  class="action-link"
                  :href="href"
                  @click="emit('source', $event, href)"
                >查看来源版本与 Celt 兼容条件</a>
              </OperationDefinition>
            </li>
          </ul>
        </template>
      </template>
    </div>
  </section>
</template>
