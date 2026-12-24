<script setup lang="ts">
import { computed } from "vue";
import { canonicalPath, type useActionFlow } from "./action-flow";
import { typeName } from "./work-labels";
const props = defineProps<{
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  describe?: (path: string) => string;
  selected?: string;
}>();
const groups = computed(() => {
  const groups = new Map<string, typeof props.options>();
  for (const o of props.options) {
    const key = o.path.startsWith("$loop.")
      ? "当前循环"
      : o.id === "inputs"
        ? "动作输入"
        : "前序步骤输出";
    const group = groups.get(key) ?? [];
    group.push(o);
    groups.set(key, group);
  }
  return groups;
});
</script>
<template>
  <optgroup
    v-for="[label, items] in groups"
    :key="label"
    :label="label"
  >
    <option
      v-for="o in items"
      :key="o.path"
      :value="
        selected && canonicalPath(selected) === o.path ? selected : o.path
      "
    >
      {{ describe?.(o.path) ?? o.path }} · {{ typeName(o.type) }}
    </option>
  </optgroup>
  <option
    v-if="selected && !options.some((o) => o.path === canonicalPath(selected!))"
    :value="selected"
    disabled
  >
    {{ selected }}（来源不可用）
  </option>
</template>
