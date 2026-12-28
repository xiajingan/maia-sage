<script setup lang="ts">
import { computed, ref } from "vue";
import type { Operation, Template } from "../../api/automation";
import {
  type FollowupOperation,
  allowed,
  resolveOperation,
  sources,
  unbind,
} from "./followup";
const props = defineProps<{
  template: Template;
  item: Template["components"][number];
  operations: Operation[];
  readOnly: boolean;
}>();
const emit = defineEmits<{ locate: [id: string] }>();
const binding = computed(() =>
  props.template.bindings?.find((b) => b.button === props.item.id),
);
const operation = computed(
  () => binding.value && resolveOperation(binding.value, props.operations),
);
const query = ref("");
const options = computed(() =>
  allowed(props.operations).filter(
    (op) =>
      op === operation.value ||
      (op.name + op.effect).includes(query.value.trim()),
  ),
);
const key = (op: Operation) => op.id + "@" + op.version;
function changeAction(value: string) {
  if (props.readOnly) return;
  const item = props.item;
  if (value !== "invoke") {
    if (
      binding.value &&
      !globalThis.confirm(
        "切换为本地操作将解除接口映射及相关完成条件。确定切换？",
      )
    )
      return;
    unbind(props.template, item.id);
  }
  item.action =
    value === "invoke" ? "invoke" : value === "reset" ? "reset" : "validate";
}
function choose(op: FollowupOperation) {
  if (props.readOnly || operation.value === op) return;
  const template = props.template;
  const inputs = binding.value?.inputs ?? { notes: "", needsFollowUp: "" };
  if (
    binding.value &&
    !globalThis.confirm(
      "从「" +
        (operation.value?.name ?? "已失效接口") +
        "」改为「" +
        op.name +
        "」？" +
        op.effect +
        "。保留同类型映射，清除原完成条件。",
    )
  )
    return;
  unbind(template, props.item.id);
  template.bindings?.push({
    button: props.item.id,
    operation: { id: op.id, version: op.version },
    inputs: { ...inputs },
  });
}
</script>
<template>
  <label>点击后
    <select
      :value="item.action"
      :disabled="readOnly"
      @change="
        changeAction(($event.target as HTMLSelectElement).value);
        ($event.target as HTMLSelectElement).value = item.action ?? '';
      "
    >
      <option value="validate">检查必填项</option>
      <option value="reset">清空本页字段</option>
      <option value="invoke">调用业务接口</option>
    </select>
  </label>
  <template v-if="item.action === 'invoke'">
    <label>选择接口<input
      v-model="query"
      type="search"
      placeholder="搜索名称或说明"
    ></label>
    <p
      v-if="binding && !operation"
      class="warning"
    >
      接口 {{ binding.operation.id }} · v{{ binding.operation.version }}
      已停用或无权使用。
    </p>
    <small v-if="!options.length">未找到可用接口。</small>
    <button
      v-for="op in options"
      :key="key(op)"
      :aria-pressed="operation === op"
      :disabled="readOnly"
      @click="choose(op)"
    >
      {{ op.name }} · v{{ op.version }}
      <small>{{ op.effect }} · 本人 ·
        {{
          op.eligibleForCompletion ? "可完成当前客户" : "保留当前客户"
        }}</small>
    </button>
    <template v-if="binding && operation">
      <h3>配置入参</h3>
      <div
        v-for="input in operation.inputs"
        :key="input.key"
      >
        <label>{{ input.name }} · {{ input.type === "string" ? "文本" : "布尔值"
        }}{{ input.required ? "（必填）" : "" }}
          <select
            v-model="binding.inputs[input.key]"
            :aria-label="input.name + '来源'"
            :disabled="readOnly"
          >
            <option value="">选择组件输出</option>
            <option
              v-for="source in sources(template, input.type)"
              :key="source.path"
              :value="source.path"
            >
              {{ source.label }} →
              {{ input.type === "string" ? "值" : "勾选状态" }}
            </option>
          </select>
        </label>
        <small v-if="binding.inputs[input.key]">{{ binding.inputs[input.key] }} ·
        </small>
        <small>示例 ·
          {{
            input.type === "string" ? "下周再联系" : "未勾选（false）"
          }}</small>
        <button
          v-if="binding.inputs[input.key]"
          class="text-action"
          :aria-label="'定位' + input.name + '来源组件'"
          @click="emit('locate', binding.inputs[input.key].split('.')[0]!)"
        >
          定位来源组件
        </button>
      </div>
      <details>
        <summary>由当前执行提供</summary>
        <small>待办明细确定客户，会话确定填报人。系统核对记录版本，冲突时保留编辑并提示核对。</small>
      </details>
      <small>成功回执 · {{ operation.receipt }}</small>
    </template>
  </template>
</template>
<style scoped>
label,
button[aria-pressed] {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
  text-align: start;
  white-space: normal;
}
</style>
