<script setup lang="ts">
import { outline } from "./flow-branches";
import StructuredValue from "../../ui/StructuredValue.vue";
import { composite, type Shape, type Value } from "../../ui/action-values";
import { computed, ref, toRef } from "vue";
import {
  useActionFlow,
  type Flow,
  type Action,
  type Operation,
  type Condition,
} from "./action-flow";
const props = defineProps<{
  flow: Flow;
  fragments?: Action[];
  operations?: Operation[];
}>();
const { sources } = useActionFlow(
  toRef(props, "flow"),
  () => props.operations ?? [],
  () => [],
  () => props.fragments ?? [],
);

const values = ref<Record<string, Value | undefined>>({});
const fields = computed(() => {
  const entries = new Map<string, Shape & { fallback?: Value }>();
  for (const [key, input] of Object.entries(props.flow.inputs))
    entries.set("$input." + key, { ...input, fallback: input.default });
  for (const { step } of outline(props.flow)) {
    if (step.kind !== "condition") continue;
    for (const clause of step.condition.clauses) {
      const expected =
        typeof clause.expected === "object" && clause.expected.kind === "ref"
          ? clause.expected.value
          : undefined;
      for (const path of [clause.source, expected]) {
        if (!path || entries.has(path)) continue;
        const option = sources(step.id).find((o) => o.path === path);
        if (option) entries.set(path, option);
      }
    }
  }
  return entries;
});
function read(path: string) {
  const key = path;
  return values.value[key] ?? fields.value.get(key)?.fallback;
}
function evaluate(clauses: Condition["clauses"], logic: Condition["logic"]) {
  const tests = clauses.map((c) => {
    const value = read(c.source);
    if (value === undefined) return undefined;
    const expected =
      typeof c.expected === "object"
        ? c.expected.kind === "ref"
          ? read(c.expected.value)
          : c.expected.value
        : c.expected;
    if (c.operator === "is_empty" || c.operator === "is_not_empty") {
      const empty =
        value === null ||
        value === "" ||
        (typeof value === "object" && !Object.keys(value).length);
      return empty === (c.operator === "is_empty");
    }
    if (value === null) return false;
    if (c.operator === "is_zero") return value === 0;
    if (c.operator === "is_true" || c.operator === "is_false")
      return value === (c.operator === "is_true");
    if (expected === undefined) return undefined;
    if (c.operator === "equals" || c.operator === "not_equals") {
      const same =
        typeof value === "object" && typeof expected === "object"
          ? Array.isArray(value) === Array.isArray(expected) &&
            Object.keys(value).length === Object.keys(expected).length &&
            Object.entries(value).every(
              ([k, v]) =>
                Object.hasOwn(expected, k) &&
                v === (expected as Record<string, unknown>)[k],
            )
          : value === expected;
      return same === (c.operator === "equals");
    }
    if (c.operator === "contains" || c.operator === "not_contains")
      return (
        typeof value === "string" &&
        typeof expected === "string" &&
        value.includes(expected) === (c.operator === "contains")
      );
    if (typeof value !== "number" || typeof expected !== "number") return false;
    return {
      gt: value > expected,
      gte: value >= expected,
      lt: value < expected,
      lte: value <= expected,
    }[c.operator];
  });
  if (tests.includes(undefined)) return;
  return logic === "and" ? tests.every(Boolean) : tests.some(Boolean);
}
function branch(condition: Condition) {
  const yes = evaluate(condition.clauses, condition.logic);
  if (yes === undefined) return "等待样例值";
  const b = yes ? condition.on_true : condition.on_false;
  const actions = {
    continue: "继续",
    stop_success: "成功结束",
    stop_failure: "失败结束",
    jump: "回到 " + b.target + "（最多 " + b.limit + " 次）",
  };
  return (
    (yes ? "满足条件 → " : "不满足条件 → ") +
    [...(b.steps ?? []).map((s) => s.name || s.id), actions[b.action]].join(
      " → ",
    )
  );
}
</script>
<template>
  <section class="flow-column">
    <p>
      仅在本页预览参数和单个判断。填写的前序结果是样例值，不会调用终端或改变草稿。
    </p>
    <template
      v-for="[key, field] in fields"
      :key="key"
    >
      <StructuredValue
        v-if="composite(field.type)"
        v-model="values[key]"
        :shape="field"
        :label="key"
        optional
      />
      <label v-else>{{ key }}
        <select
          v-if="field.type === 'boolean'"
          v-model="values[key]"
        >
          <option :value="undefined">
            {{
              field.fallback === undefined
                ? "请选择"
                : "默认值 " + field.fallback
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
    </template>
    <h3>逐步核对</h3>
    <template
      v-for="{ step } in outline(flow)"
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
