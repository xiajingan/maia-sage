<script setup lang="ts">
import { computed, ref, toRef } from "vue";
import {
  canonicalPath,
  useActionFlow,
  type Flow,
  type Operation,
  type Condition,
} from "./action-flow";
const props = defineProps<{ flow: Flow; operations?: Operation[] }>();
const { sources } = useActionFlow(
  toRef(props, "flow"),
  () => props.operations ?? [],
  () => [],
);
type Value = string | number | boolean;
const values = ref<Record<string, Value | undefined>>({});
const fields = computed(() => {
  const entries = new Map<string, { type: string; fallback?: Value }>();
  for (const [key, input] of Object.entries(props.flow.inputs))
    entries.set("$input." + key, { type: input.type, fallback: input.default });
  for (const step of props.flow.steps) {
    if (step.kind !== "condition") continue;
    for (const clause of step.condition.clauses) {
      if (!clause.source || entries.has(canonicalPath(clause.source))) continue;
      const type = sources(step.id).find((o) => o.path === clause.source)?.type;
      if (type) entries.set(clause.source, { type });
    }
  }
  return entries;
});
function read(path: string) {
  const key = canonicalPath(path);
  return values.value[key] ?? fields.value.get(key)?.fallback;
}
function branch(condition: Condition) {
  const tests = condition.clauses.map((c) => {
    const value = read(c.source);
    if (value === undefined) return undefined;
    if (c.operator === "equals") return value === c.expected;
    if (c.operator === "is_empty") return value === "";
    if (c.operator === "is_zero") return value === 0;
    return value === (c.operator === "is_true");
  });
  if (tests.includes(undefined)) return "等待样例值";
  const yes =
    condition.logic === "and" ? tests.every(Boolean) : tests.some(Boolean);
  const b = yes ? condition.on_true : condition.on_false;
  const actions = {
    continue: "继续",
    skip: "跳过 " + (b.targets ?? []).join("、"),
    stop_skipped: "结束 · 跳过",
    stop_failure: "结束 · 失败",
    stop_success: "结束 · 成功",
  };
  return (yes ? "满足条件 → " : "不满足条件 → ") + actions[b.action];
}
</script>
<template>
  <section class="flow-column">
    <p>
      仅在本页预览参数和单个判断。填写的前序结果是样例值，不会调用终端或改变草稿。
    </p>
    <label
      v-for="[key, field] in fields"
      :key="key"
    >{{ key }}
      <select
        v-if="field.type === 'boolean'"
        v-model="values[key]"
      >
        <option :value="undefined">
          {{
            field.fallback === undefined ? "请选择" : "默认值 " + field.fallback
          }}
        </option>
        <option :value="true">是</option>
        <option :value="false">否</option>
      </select>
      <input
        v-else
        :key="field.type"
        v-model="values[key]"
        :placeholder="String(field.fallback ?? '请输入样例值')"
        :type="field.type === 'string' ? 'text' : 'number'"
        :step="field.type === 'integer' ? 1 : 'any'"
      >
    </label>
    <h3>逐步核对</h3>
    <template
      v-for="step in flow.steps"
      :key="step.id"
    >
      <div
        v-if="step.kind === 'condition'"
        class="flow-route"
      >
        <code>{{ step.id }}</code>{{ branch(step.condition) }}
      </div>
      <p v-else-if="!Object.keys(step.input_mapping).length">
        {{ step.id }} · 无参数映射
      </p>
      <template v-else>
        <div
          v-for="(m, key) in step.input_mapping"
          :key="key"
          class="flow-route"
        >
          <code>{{ step.id }}.{{ key }}</code>
          {{
            m.kind === "resource"
              ? m.resourceId + " · v" + m.resourceVersion
              : m.kind === "ref"
                ? (read(m.value) ?? m.value)
                : m.value
          }}
        </div>
      </template>
    </template>
    <button
      type="button"
      @click="values = {}"
    >
      重置样例
    </button>
  </section>
</template>
