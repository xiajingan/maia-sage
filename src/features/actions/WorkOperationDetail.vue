<script setup lang="ts">
import { computed } from "vue";
import { DetailDialog, DetailGroup } from "../../ui";
import type { Operation } from "./action-flow";
import OperationContract from "./OperationContract.vue";
import { fieldName, optionLabel, typeName, outputLabel } from "./work-labels";
import StatusText from "../../ui/StatusText.vue";
const props = defineProps<{ op: Operation; scope: string }>();
defineEmits<{ close: [] }>();
const inputs = computed(() => Object.entries(props.op.inputs));
const outputs = computed(() => Object.entries(props.op.outputs));
</script>
<template>
  <DetailDialog
    :title="op.name"
    :eyebrow="
      [scope, op.category, op.id]
        .filter(Boolean)
        .join(' · ')
    "
    @close="$emit('close')"
  >
    <template #status>
      <StatusText
        :label="op.available ? '可用' : '暂不可用'"
        :tone="op.available ? 'success' : 'warning'"
      />
    </template>
    <p
      v-if="!op.available"
      role="status"
    >
      {{
        op.reason === "MODEL_UNAVAILABLE"
          ? "尚未配置可用的识别模型。"
          : "当前环境未开放此操作。"
      }}
    </p>
    <OperationContract :contract="op.contract" />
    <DetailGroup
      title="输入参数"
      :count="inputs.length"
    >
      <div
        v-if="inputs.length"
        class="op-fields"
      >
        <article
          v-for="[key, field] in inputs"
          :key="key"
        >
          <h4>
            {{ fieldName(key) }}
            <code>{{ key }}</code>
          </h4>
          <small>{{ typeName(field.type) }} ·
            {{ field.required ? "必填" : "可选" }}
            <template
              v-if="field.minimum !== undefined && field.maximum !== undefined"
            >
              · {{ field.minimum }} 至 {{ field.maximum }}</template>
            <template v-else-if="field.minimum !== undefined">
              · 最小 {{ field.minimum }}</template>
            <template v-else-if="field.maximum !== undefined">
              · 最大 {{ field.maximum }}</template>
          </small>
          <small v-if="op.contract?.defaults[key] !== undefined">
            默认值 {{ optionLabel(key, op.contract.defaults[key]) }}
          </small>
          <p v-if="op.inputDescriptions?.[key]">
            {{ op.inputDescriptions[key] }}
          </p>
          <p v-if="op.id === 'uia_locate' && key === 'control'">
            编排时仅列出绑定模板提供的控件。共用子动作只能选择各调用方都可定位的控件，桌面控件按执行环境和用途提供。
          </p>
          <p v-else-if="field.enum?.length">
            可选值
            <code>{{
              field.enum.map((value) => optionLabel(key, value)).join(" / ")
            }}</code>
          </p>
        </article>
      </div>
      <p v-else>
        此操作无需填写参数。
      </p>
    </DetailGroup>
    <DetailGroup
      title="输出结果"
      :count="outputs.length"
    >
      <div
        v-if="outputs.length"
        class="op-fields"
      >
        <article
          v-for="[key, type] in outputs"
          :key="key"
        >
          <h4>
            {{ outputLabel(key, op.id) }}
            <small>{{ typeName(type)
            }}{{
              op.contract?.optionalOutputs.includes(key) ? " · 可选输出" : ""
            }}</small>
          </h4>
          <code>{{ key }}</code>
          <p v-if="op.outputDescriptions?.[key]">
            {{ op.outputDescriptions[key] }}
          </p>
        </article>
      </div>
      <p v-else>
        此操作仅返回步骤执行信息。
      </p>
    </DetailGroup>
  </DetailDialog>
</template>
<style scoped>
.op-fields article {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}
.op-fields article + article {
  margin-block-start: var(--space-3);
  padding-block-start: var(--space-3);
  border-block-start: var(--line-thin) solid var(--color-line);
}
.op-fields h4,
.op-fields p {
  margin: 0;
  font-size: var(--text-body);
}
.op-fields p {
  flex-basis: 100%;
  font-size: var(--text-small);
}
.op-fields :is(small, code) {
  color: var(--color-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-normal);
}
</style>
