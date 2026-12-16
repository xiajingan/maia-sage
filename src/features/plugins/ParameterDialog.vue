<script setup lang="ts">
import { ref, computed } from "vue";
import Dialog from "primevue/dialog";
import { type Flow, type useActionFlow } from "./action-flow";

import FlowSourceOptions from "./FlowSourceOptions.vue";
import FieldShape from "./FieldShape.vue";
import { structure } from "../../ui/action-values";
import FlowDefault from "./FlowDefault.vue";
const props = defineProps<{
  inputs: boolean;
  composed?: boolean;
  merge?: boolean;
  keys: string[];
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  describe: (key: string) => string;
}>();
const emit = defineEmits<{
  close: [];
  addMerge: [
    string,
    {
      type: Flow["inputs"][string]["type"];
      description: string;
      required: boolean;
    },
  ];
  addInput: [string, Flow["inputs"][string]];
  addOutput: [string, Flow["outputs"][string]];
}>();
const description = ref("");
const key = ref(""),
  label = ref(""),
  source = ref("");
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
  if (props.merge) {
    emit("addMerge", key.value, {
      type: input.value.type,
      ...structure(input.value),
      description: description.value,
      required: input.value.required,
    });
    return;
  }
  if (props.inputs)
    emit("addInput", key.value, {
      ...input.value,
      ...(description.value ? { description: description.value } : {}),
      ...(label.value ? { label: label.value } : {}),
    });
  else {
    const result = props.options.find((item) => item.path === source.value);
    if (!result) return;
    emit("addOutput", key.value, {
      type: result.type as Flow["outputs"][string]["type"],
      ...structure(result),
      source: result.path,
      ...(props.composed
        ? {
            required: input.value.required,
            ...(description.value ? { description: description.value } : {}),
          }
        : {}),
    });
  }
}
</script>
<template>
  <Dialog
    visible
    modal
    :draggable="false"
    :header="merge ? '添加汇合输出' : inputs ? '添加输入参数' : '添加输出参数'"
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
      <label
        v-if="composed"
        class="work-stack"
      >字段说明<input
        v-model.trim="description"
        maxlength="512"
        placeholder="说明用途和取值含义"
      ></label>
      <template v-if="inputs || merge">
        <label
          v-if="inputs"
          class="work-stack"
        >显示名称<input
          v-model.trim="label"
          placeholder="例如 最低置信度"
          maxlength="128"
        ></label>
        <FieldShape
          :model-value="input"
          :composed="composed"
        />
        <label><input
          v-model="input.required"
          type="checkbox"
        > 必填</label>
        <FlowDefault
          v-if="inputs"
          :model-value="input"
        />
      </template>
      <template v-else>
        <label v-if="composed"><input
          v-model="input.required"
          type="checkbox"
        > 必需输出</label>
        <label class="work-stack">返回来源<select
          v-model="source"
          required
        >
          <option value="">选择输入或步骤输出</option>
          <FlowSourceOptions
            :options="options"
            :describe="describe"
          /></select></label>
        <small v-if="!options.length">请先声明可用输入或添加有返回值的步骤。</small>
      </template>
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
        :disabled="
          !key ||
            !!error ||
            (!inputs && !merge && !source) ||
            (merge && !description)
        "
      >
        确认添加
      </button>
    </template>
  </Dialog>
</template>
