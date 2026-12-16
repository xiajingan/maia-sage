<script setup lang="ts">
import StructuredValue from "../../ui/StructuredValue.vue";
import type { Flow } from "./action-flow";
const input = defineModel<Flow["inputs"][string]>({ required: true });
defineProps<{ label?: string }>();
</script>
<template>
  <StructuredValue
    v-if="input.type === 'object' || input.type === 'array'"
    v-model="input.default"
    :shape="input"
    :label="label ?? '默认值'"
    optional
  />
  <label v-else>{{ label ?? "默认值" }}
    <select
      v-if="input.type === 'boolean'"
      v-model="input.default"
    >
      <option :value="undefined">不设置</option>
      <option :value="true">是</option>
      <option :value="false">否</option>
    </select>
    <input
      v-else
      :key="input.type"
      v-model="input.default"
      :type="input.type === 'string' ? 'text' : 'number'"
      :step="input.type === 'integer' ? 1 : 'any'"
      @change="input.default === '' && delete input.default"
    >
  </label>
</template>
