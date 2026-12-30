<script setup lang="ts">
import { ref, computed } from "vue";
import Dialog from "../../ui/Dialog.vue";
import { type Flow } from "./action-flow";

import FieldShape from "./FieldShape.vue";
import { structure } from "../../ui/action-values";
import FlowDefault from "./FlowDefault.vue";
const props = defineProps<{
  inputs: boolean;

  keys: string[];
  allowMatch?: boolean;
}>();
const emit = defineEmits<{
  close: [];
  addInput: [string, Flow["inputs"][string]];
  addOutput: [string, Flow["outputs"][string]];
}>();
const description = ref("");
const key = ref(""),
  label = ref("");
const match = ref(false);
const input = ref<Flow["inputs"][string]>({ type: "string", required: true });
const error = computed(() =>
  !key.value
    ? ""
    : !/^[a-z][a-z0-9_]{0,47}$/.test(key.value)
      ? "请用小写字母开头，仅包含小写字母、数字和下划线。"
      : props.keys.includes(key.value) ||
          ["prototype", "constructor"].includes(key.value)
        ? "标识已被使用或保留，请更换。"
        : "",
);
function submit() {
  if (!key.value || error.value || props.keys.length >= 32) return;
  if (props.inputs)
    emit("addInput", key.value, {
      ...input.value,
      ...(description.value ? { description: description.value } : {}),
      ...(label.value ? { label: label.value } : {}),
    });
  else {
    emit("addOutput", key.value, {
      type: match.value ? "match" : input.value.type,
      ...(match.value ? {} : structure(input.value)),
      required: match.value ? false : input.value.required,
      ...(description.value ? { description: description.value } : {}),
    });
  }
}
</script>
<template>
  <Dialog
    focus-input
    visible
    modal
    :draggable="false"
    :header="inputs ? '添加输入参数' : '添加输出参数'"
    class="work-dialog work-dialog-compact"
    @update:visible="emit('close')"
  >
    <form
      id="add-flow-parameter"
      class="work-stack"
      @submit.prevent="submit"
    >
      <label class="work-stack">字段标识<input
        v-model.trim="key"
        autofocus
        required
        placeholder="例如 threshold"
        maxlength="48"
        :aria-invalid="!!error"
        aria-describedby="parameter-help"
      ></label>
      <small
        id="parameter-help"
        :role="error ? 'alert' : undefined"
      >{{
        error || "以小写字母开头，可用小写字母、数字和下划线。"
      }}</small>
      <label class="work-stack">字段说明<input
        v-model.trim="description"
        maxlength="512"
        placeholder="说明用途和取值含义"
      ></label>
      <template v-if="!match">
        <label
          v-if="inputs"
          class="work-stack"
        >显示名称<input
          v-model.trim="label"
          placeholder="例如 最低置信度"
          maxlength="128"
        ></label>
        <FieldShape :model-value="input" />
        <label><input
          v-model="input.required"
          type="checkbox"
        > 必填</label>
        <FlowDefault
          v-if="inputs"
          :model-value="input"
        />
      </template>
      <label v-if="allowMatch && !inputs"><input
        v-model="match"
        type="checkbox"
      >
        返回临时点击目标（仅同步子动作）</label>
    </form>
    <template #footer>
      <button
        type="button"
        @click="emit('close')"
      >
        取消
      </button>
      <button
        class="primary"
        form="add-flow-parameter"
        type="submit"
        :disabled="!key || !!error"
      >
        确认添加
      </button>
    </template>
  </Dialog>
</template>
