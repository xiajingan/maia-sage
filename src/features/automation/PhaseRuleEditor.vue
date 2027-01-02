<script setup lang="ts">
import { computed, ref } from "vue";
import Dialog from "../../ui/Dialog.vue";
import type { ExecutionPhase } from "./execution-phase";
import ExecutionStatePicker from "./ExecutionStatePicker.vue";
import { phaseRuleIssue, phaseSummary, sameCondition, type PhaseChoices, type PhaseRules } from "./phase-rules";
const props = defineProps<{
  phase: ExecutionPhase;
  rules: PhaseRules;
  choices: PhaseChoices;
  readOnly: boolean;
}>();
const emit = defineEmits<{ close: []; apply: [rules: PhaseRules] }>();
const selected = ref(props.phase);
const draft = ref<PhaseRules>({
  running: {
    match: props.rules.running.match,
    conditions: [...props.rules.running.conditions],
  },
  completed: { ...props.rules.completed },
});
const validConditions = computed(() => draft.value.running.conditions.filter(condition =>
  props.choices.conditions.some(option => !option.reason && sameCondition(option.value, condition))));
const issue = computed(() => phaseRuleIssue(draft.value, props.choices));
function apply() {
  if (props.readOnly || issue.value) return;
  emit("apply", draft.value);
}
</script>

<template>
  <Dialog
    visible
    modal
    header="进入条件"
    class="asset-dialog"
    :draggable="false"
    @update:visible="emit('close')"
  >
    <div class="asset-panel">
      <ExecutionStatePicker
        v-model="selected"
        label="配置阶段"
      />
      <template v-if="selected === 'preparing'">
        <p>有当前执行项，尚未进入执行中或已完成时，自动显示准备中。</p>
        <small>执行中 · {{ phaseSummary('running', draft, choices) }}</small>
        <small>已完成 · {{ phaseSummary('completed', draft, choices) }}</small>
      </template>
      <template v-else-if="selected === 'running'">
        <label>
          匹配方式
          <select
            v-model="draft.running.match"
            :disabled="readOnly"
          >
            <option value="all">全部满足</option>
            <option value="any">任一满足</option>
          </select>
        </label>
        <div
          class="asset-panel"
          role="group"
          aria-label="执行条件"
        >
          <label
            v-for="option in choices.conditions"
            :key="option.value.fact"
            class="option"
          >
            <input
              v-model="draft.running.conditions"
              type="checkbox"
              :disabled="readOnly || !!option.reason"
              :value="option.value"
            >
            <span>{{ option.name }}
              <small>{{ option.value.fact === "contact.opened" ? "组件交互" : "系统条件" }} · {{ option.reason || option.description }}</small>
            </span>
          </label>
        </div>
        <button
          v-if="validConditions.length < draft.running.conditions.length && !readOnly"
          @click="draft.running.conditions = validConditions"
        >
          清除失效条件
        </button>
      </template>
      <template v-else>
        <p>选择当前项的成功回执。保存草稿或调用超时都不会完成当前项。</p>
        <div
          class="asset-panel"
          role="radiogroup"
          aria-label="完成回执"
        >
          <label
            v-for="option in choices.receipts"
            :key="option.value.componentId"
            class="option"
          >
            <input
              v-model="draft.completed"
              type="radio"
              name="completion"
              :disabled="readOnly || !!option.reason"
              :value="option.value"
            >
            <span>{{ option.name }}
              <small>{{ option.reason || option.description }}</small>
              <small v-if="!option.reason">{{ option.value.receipt }}</small>
            </span>
          </label>
          <small v-if="!choices.receipts.length">请先添加正文组件或绑定正式提交按钮。</small>
        </div>
      </template>
      <small v-if="selected === 'running' && draft.running.match === 'any' && validConditions.length > 1">
        选择任一满足时，系统就绪即可执行，无需再次打开会话。
      </small>
      <small v-else>进入执行中始终需要本轮有效授权。模板规则不会授予权限或推进队列。</small>
      <p
        v-if="issue && selected !== 'preparing'"
        class="warning"
        role="status"
      >
        {{ issue }}
      </p>
    </div>
    <template #footer>
      <button @click="emit('close')">
        {{ readOnly ? "关闭" : "取消" }}
      </button>
      <button
        v-if="selected !== 'preparing' && !readOnly"
        class="primary"
        :disabled="!!issue"
        @click="apply"
      >
        应用条件
      </button>
    </template>
  </Dialog>
</template>

<style scoped>
.option {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  min-block-size: var(--touch-target);
}
.option input {
  accent-color: var(--color-action);
}
.option:has(:disabled) {
  color: var(--color-muted);
}
.option small {
  display: block;
}
</style>
