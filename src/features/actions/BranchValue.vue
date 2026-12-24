<script setup lang="ts">
import StructuredValue from "../../ui/StructuredValue.vue";
import { initial, composite } from "../../ui/action-values";
import type { Branch } from "./flow-branches";
import type { Condition, useActionFlow } from "./action-flow";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import { typeName } from "./work-labels";
import { computed } from "vue";
const branch=defineModel<Branch>({required:true});
const props = defineProps<{
  name: string;
  field: string;
  output: NonNullable<Condition["outputs"]>[string];
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  describe?: (path: string) => string;
}>();
const mapping = computed(() => branch.value.output_mapping?.[props.field]);
function select(value: string) {
  const map = (branch.value.output_mapping ??= {});
  if (!value) delete map[props.field];
  else if (value === "literal")
    map[props.field] = { kind: "literal", value: initial(props.output.type) };
  else map[props.field] = { kind: "ref", value };
}
</script>
<template>
  <div
    class="work-stack"
    :data-field="name + ' · ' + field"
  >
    <label>{{ name }} · {{ field }} · {{ typeName(output.type)
    }}{{ output.required === false ? "（可选）" : "（必需）" }}
      <select
        :value="mapping?.kind === 'ref' ? mapping.value : (mapping?.kind ?? '')"
        @change="select(($event.target as HTMLSelectElement).value)"
      >
        <option value="">选择汇合值</option>
        <option value="literal">常量</option>
        <FlowSourceOptions
          :options="options"
          :describe="describe"
          :selected="mapping?.kind === 'ref' ? mapping.value : undefined"
        />
      </select>
    </label>
    <StructuredValue
      v-if="mapping?.kind === 'literal' && composite(output.type)"
      v-model="mapping.value"
      :shape="output"
      :label="name + ' · ' + field + ' 常量'"
    />
    <label v-else-if="mapping?.kind === 'literal'">{{ name }} · {{ field }} 常量
      <select
        v-if="output.type === 'boolean'"
        v-model="mapping.value"
      >
        <option :value="true">是</option>
        <option :value="false">否</option>
      </select>
      <input
        v-else
        v-model="mapping.value"
        :type="output.type === 'string' ? 'text' : 'number'"
        :step="output.type === 'integer' ? 1 : 'any'"
      >
    </label>
  </div>
</template>
