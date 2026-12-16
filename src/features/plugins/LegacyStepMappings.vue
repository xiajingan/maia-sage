<script setup lang="ts">
import { computed, toRef } from "vue";
import {
  canonicalPath,
  type Flow,
  type Step,
  type Resource,
} from "./action-flow";
import { timeoutValue } from "./legacy-action";
const props = defineProps<{
  step: Step;
  describe: (path: string) => string;
  stepResources?: Resource[];
  actionId?: string;
  resourcePath?: (id: string) => string;
}>();
const flow = defineModel<Flow>({ required: true });
const step = toRef(props, "step");
const emit = defineEmits<{ select: [id: string] }>();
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
const rechecks: Record<string, string> = {
  press_enter: "当前会话与完整草稿",
  submit_account_binding_code: "绑定表单内容与提交目标",
  confirm_sign_out: "退出确认窗口与点击位置",
};
const recheck = computed({
  get: () =>
    step.value?.kind === "operation" && !!step.value.input_mapping.recheck,
  set: (value: boolean) => {
    const s = step.value;
    if (s?.kind !== "operation" || !rechecks[s.type]) return;
    if (value) s.input_mapping.recheck = { kind: "literal", value: true };
    else delete s.input_mapping.recheck;
  },
});
const timeoutInputs = computed(() =>
  Object.entries(flow.value.inputs).filter(
    ([, p]) =>
      p.type === "integer" &&
      typeof p.default === "number" &&
      p.default >= 1 &&
      p.default <= 20,
  ),
);
const wait = computed(() =>
  step.value?.kind === "operation"
    ? step.value.input_mapping.wait_seconds
    : undefined,
);

function setTimeoutSource(value: string) {
  const s = step.value;
  if (s?.kind !== "operation") return;
  if (value === "literal") {
    s.input_mapping.wait_seconds = {
      kind: "literal",
      value: timeoutValue(flow.value, s) ?? 5,
    };
    return;
  }
  const extracting = value === "share";
  if (extracting) {
    const seconds = timeoutValue(flow.value, s);
    if (
      typeof seconds !== "number" ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 20
    )
      return;
    let n = 1;
    while (Object.hasOwn(flow.value.inputs, "wait_" + n)) n++;
    flow.value.inputs["wait_" + n] = {
      type: "integer",
      required: false,
      default: seconds,
      label: "核验超时 " + n,
      ...(flow.value.kind ? { description: "核验超时（秒）" } : {}),
    };
    value = "$input.wait_" + n;
  }
  s.input_mapping.wait_seconds = { kind: "ref", value };
  if (extracting) emit("select", "inputs");
}
</script>
<template>
  <fieldset
    v-if="wait"
    data-field="wait_seconds"
  >
    <legend>参数映射</legend>
    <label>核验超时来源
      <select
        :value="wait.kind === 'ref' ? canonicalPath(wait.value) : 'literal'"
        @change="setTimeoutSource(($event.target as HTMLSelectElement).value)"
      >
        <option value="literal">仅此步骤 · 固定值</option>
        <optgroup
          v-if="timeoutInputs.length"
          label="动作输入"
        >
          <option
            v-for="[key, param] in timeoutInputs"
            :key="key"
            :value="'$input.' + key"
          >
            {{ param.label || key }} · {{ key }} · {{ param.default }} 秒
          </option>
        </optgroup>
      </select>
    </label>
    <template v-if="wait.kind === 'literal'">
      <label>核验超时（秒）<input
        v-model.number="wait.value"
        type="number"
        step="1"
        min="1"
        max="20"
        required
      ></label>
      <button
        type="button"
        :disabled="
          Object.keys(flow.inputs).length >= 32 ||
            typeof wait.value !== 'number' ||
            !Number.isInteger(wait.value) ||
            wait.value < 1 ||
            wait.value > 20
        "
        @click="setTimeoutSource('share')"
      >
        提取为动作参数
      </button>
      <small>提取后，其他步骤可选择同一个超时参数。</small>
    </template>
    <button
      v-else-if="wait.kind === 'ref'"
      type="button"
      class="text-action"
      @click="emit('select', 'inputs')"
    >
      编辑共享参数 · {{ describe(wait.value) }} ↗
    </button>
  </fieldset>
  <template v-if="step?.kind === 'operation' && rechecks[step.type]">
    <label class="flow-check"><input
      v-model="recheck"
      type="checkbox"
    >提交前再次核验</label>
    <small>再次核对{{
      rechecks[step.type]
    }}，不一致时立即停止。关闭后仍保留必需校验。</small>
  </template>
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
  <small v-if="step">每个核验环节最多等待 1 至 20
    秒，条件满足即可继续。多次核验分别计时。需要额外停顿时，请设置执行前或执行后等待。</small>
</template>
