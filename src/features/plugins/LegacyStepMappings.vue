<script setup lang="ts">
import { computed, toRef } from "vue";
import { type Step, type Resource } from "./action-flow";
const props = defineProps<{
  step: Step;
  describe: (path: string) => string;
  stepResources?: Resource[];
  actionId?: string;
  resourcePath?: (id: string) => string;
}>();
const step = toRef(props, "step");
const usedResources = computed(() =>
  props.stepResources?.filter((r) =>
    r.builtinSource?.uses.some(
      (use) =>
        use.actionId === props.actionId &&
        step.value?.kind === "operation" &&
        use.stepIds.includes(step.value.type),
    ),
  ),
);
const wait = computed(() =>
  step.value.kind === "operation"
    ? step.value.input_mapping.wait_seconds
    : undefined,
);
</script>
<template>
  <div class="work-stack">
    <strong>旧版步骤已停用</strong>
    <small>原参数仅供参考。请选择「更换操作」重新配置，或删除此步骤。保存前不会修改原草稿。</small>
    <span v-if="wait">核验超时 ·
      {{
        wait.kind === "ref"
          ? describe(wait.value)
          : wait.kind === "literal"
            ? wait.value + " 秒"
            : "—"
      }}</span>
    <span v-if="step.kind === 'operation' && step.input_mapping.recheck">原步骤已开启额外复核</span>
  </div>
  <div
    v-if="usedResources?.length"
    class="flow-route builtin-source-links"
  >
    <strong>内置资源</strong>
    <a
      v-for="r in usedResources"
      :key="r.id"
      :href="resourcePath?.(r.id)"
      target="_blank"
      rel="noopener"
      :aria-label="r.definition.name + '（新窗口查看）'"
    >{{ r.definition.name }} ↗</a>
  </div>
</template>
