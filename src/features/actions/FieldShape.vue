<script setup lang="ts">
import { ref } from "vue";
import { scalarTypes, type Flow } from "./action-flow";
import { typeName } from "./work-labels";
const input = defineModel<
  Flow["outputs"][string] & { default?: Flow["inputs"][string]["default"] }
>({ required: true });
defineProps<{
  allowMatch?: boolean;
}>();
const key = ref("");
function reset() {
  const field = input.value;
  delete field.default;
  delete field.items;
  delete field.fields;
  if (field.type === "array") field.items = { type: "string" };
  if (field.type === "object") field.fields = {};
}
function add() {
  const field = input.value;
  if (!field.fields || !key.value) return;
  field.fields[key.value] = {
    type: "string",
    required: true,
    description: key.value,
  };
  key.value = "";
  delete field.default;
}
</script>
<template>
  <label class="work-stack">类型<select
    v-model="input.type"
    @change="reset"
  >
    <option
      v-for="t in [
        ...scalarTypes,
        'array',
        'object',
        ...(allowMatch ? ['match'] : []),
      ]"
      :key="t"
      :value="t"
    >
      {{ typeName(t) }}
    </option>
  </select></label>
  <label
    v-if="input.type === 'array' && input.items"
    class="work-stack"
  >数组元素类型<select
    v-model="input.items.type"
    @change="delete input.default"
  >
    <option
      v-for="t in scalarTypes"
      :key="t"
      :value="t"
    >
      {{ typeName(t) }}
    </option>
  </select></label>
  <template v-if="input.type === 'object' && input.fields">
    <fieldset
      v-for="(f, k) in input.fields"
      :key="k"
      class="work-stack"
    >
      <legend>{{ k }}</legend>
      <label>子字段说明<input
        v-model.trim="f.description"
        maxlength="512"
        required
      ></label>
      <label>子字段类型<select
        v-model="f.type"
        @change="delete input.default"
      >
        <option
          v-for="t in scalarTypes"
          :key="t"
          :value="t"
        >
          {{ typeName(t) }}
        </option>
      </select></label>
      <label class="flow-check"><input
        v-model="f.required"
        type="checkbox"
      >必需</label>
      <button
        type="button"
        @click="
          delete input.fields[k];
          delete input.default;
        "
      >
        移除子字段
      </button>
    </fieldset>
    <label class="work-stack">子字段标识<input
      v-model.trim="key"
      maxlength="48"
      placeholder="例如 active"
    ></label>
    <button
      type="button"
      :disabled="
        Object.keys(input.fields).length >= 32 ||
          !/^[a-z][a-z0-9_]{0,47}$/.test(key) ||
          ['prototype', 'constructor'].includes(key) ||
          Object.hasOwn(input.fields, key)
      "
      @click="add"
    >
      添加子字段
    </button>
  </template>
</template>
