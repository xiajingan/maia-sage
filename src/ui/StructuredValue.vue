<script setup lang="ts">
import { computed } from "vue";
import { type Shape, type Value, initial, accepts } from "./action-values";
const props = defineProps<{
  shape: Shape;
  label: string;
  optional?: boolean;
  disabled?: boolean;
}>();
const value = defineModel<Value | undefined>({ required: true });
type Scalar = Exclude<Value, object>;
const entries = computed(() =>
  Array.isArray(value.value)
    ? value.value.map((_, i) => ({
        key: String(i),
        type: props.shape.items?.type ?? "string",
        label: "第 " + (i + 1) + " 项",
        required: true,
      }))
    : Object.entries(props.shape.fields ?? {}).map(([key, f]) => ({
        key,
        type: f.type,
        label: f.description + " · " + key,
        required: f.required,
      })),
);
const data = computed(() => value.value as Record<string, Scalar> | undefined);
function change(key: string, next?: Scalar) {
  const copy = Array.isArray(value.value)
    ? [...value.value]
    : { ...data.value };
  if (next === undefined) {
    if (Array.isArray(copy)) copy.splice(Number(key), 1);
    else delete copy[key];
  } else if (Array.isArray(copy)) copy[Number(key)] = next;
  else copy[key] = next;
  value.value = copy;
}
</script>
<template>
  <fieldset
    class="structured-value"
    :disabled="disabled"
  >
    <legend>{{ label }}</legend>
    <button
      v-if="value === undefined"
      type="button"
      @click="value = initial(shape.type)"
    >
      设置{{ label }}
    </button>
    <template v-else>
      <div
        v-for="entry in entries"
        :key="entry.key"
      >
        <label v-if="entry.required || data?.[entry.key] !== undefined">{{ entry.label }}
          <select
            v-if="entry.type === 'boolean'"
            :value="
              data?.[entry.key] === undefined ? '' : String(data[entry.key])
            "
            @change="
              change(
                entry.key,
                ($event.target as HTMLSelectElement).value === 'true',
              )
            "
          >
            <option
              disabled
              value=""
            >请选择</option>
            <option value="true">是</option>
            <option value="false">否</option>
          </select>
          <input
            v-else
            :type="entry.type === 'string' ? 'text' : 'number'"
            :step="entry.type === 'integer' ? 1 : 'any'"
            :value="data?.[entry.key]"
            @input="
              (event) => {
                const el = event.target as HTMLInputElement;
                change(
                  entry.key,
                  entry.type === 'string' || !el.value
                    ? el.value
                    : el.valueAsNumber,
                );
              }
            "
          >
        </label>
        <button
          v-else
          type="button"
          @click="change(entry.key, initial(entry.type) as Scalar)"
        >
          添加{{ entry.label }}
        </button>
        <button
          v-if="
            Array.isArray(value) ||
              (!entry.required && data?.[entry.key] !== undefined)
          "
          type="button"
          @click="change(entry.key)"
        >
          移除{{ entry.label }}
        </button>
      </div>
      <button
        v-if="Array.isArray(value)"
        :disabled="value.length >= 32"
        type="button"
        @click="
          value = [...value, initial(shape.items?.type ?? 'string') as Scalar]
        "
      >
        添加数组项
      </button>
      <small
        v-if="!accepts(shape, value)"
        role="alert"
      >请按声明补全必需项并核对类型。</small>
      <button
        v-if="optional"
        type="button"
        @click="value = undefined"
      >
        移除{{ label }}
      </button>
    </template>
  </fieldset>
</template>
<style scoped>
.structured-value,
.structured-value div,
.structured-value label {
  display: grid;
  min-inline-size: 0;
  gap: var(--space-2);
  overflow-wrap: anywhere;
}
.structured-value {
  margin: 0;
  padding: var(--space-2);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
}
.structured-value input {
  min-inline-size: 0;
}
</style>
