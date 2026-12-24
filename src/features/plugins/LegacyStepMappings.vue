<script setup lang="ts">
import { computed, toRef } from "vue";
import { type Step } from "./action-flow";
const props = defineProps<{
  step: Step;
  describe: (path: string) => string;
}>();
const step = toRef(props, "step");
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
</template>
