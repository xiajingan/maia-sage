<script setup lang="ts">
import { operators, type Condition, type useActionFlow } from "./action-flow";
const props = defineProps<{
  describe?: (path: string) => string;
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  later: { id: string; name: string }[];
}>();
const emit = defineEmits<{ select: [id: string] }>();
const condition = defineModel<Condition>({ required: true });
const branches = [
  { key: "on_true", title: "满足条件" },
  { key: "on_false", title: "不满足条件" },
] as const;
const names: Record<string, string> = {
  is_true: "为真",
  is_false: "为假",
  is_zero: "为零",
  is_empty: "为空",
  equals: "等于",
  continue: "继续",
  skip: "跳过指定步骤",
  stop_success: "结束 · 成功",
  stop_failure: "结束 · 失败",
  stop_skipped: "结束 · 跳过",
};
function source(path: string) {
  return props.options.find((o) => o.path === path);
}
function reset(clause: Condition["clauses"][number], changed = false) {
  const type = source(clause.source)?.type;
  if (changed) clause.operator = operators(type)[0] as typeof clause.operator;
  if (clause.operator === "equals")
    clause.expected = type === "boolean" ? true : type === "string" ? "" : 0;
  else delete clause.expected;
}
</script>
<template>
  <label>条件关系<select v-model="condition.logic">
    <option value="and">全部满足（AND）</option>
    <option value="or">任意满足（OR）</option>
  </select></label>
  <fieldset
    v-for="(clause, i) in condition.clauses"
    :key="i"
  >
    <legend>条件 {{ i + 1 }}</legend>
    <label>判断来源<select
      v-model="clause.source"
      required
      @change="reset(clause, true)"
    >
      <option value="">请选择</option>
      <option
        v-for="o in options"
        :key="o.path"
        :value="o.path"
      >
        {{ describe?.(o.path) ?? o.path }} · {{ o.type }}
      </option>
      <option
        v-if="clause.source && !source(clause.source)"
        disabled
      >
        {{ clause.source }}
      </option>
    </select></label>
    <button
      v-if="source(clause.source)"
      type="button"
      class="text-action"
      @click="emit('select', source(clause.source)!.id)"
    >
      查看来源 ↗
    </button>
    <label>比较方式<select
      v-model="clause.operator"
      @change="reset(clause)"
    >
      <option
        v-for="op in operators(source(clause.source)?.type)"
        :key="op"
        :value="op"
      >
        {{ names[op] }}
      </option>
    </select></label>
    <label v-if="clause.operator === 'equals'">期望值
      <select
        v-if="source(clause.source)?.type === 'boolean'"
        v-model="clause.expected"
      >
        <option :value="true">是</option>
        <option :value="false">否</option>
      </select>
      <input
        v-else
        :key="clause.source"
        v-model="clause.expected"
        :type="source(clause.source)?.type === 'string' ? 'text' : 'number'"
        step="any"
      >
    </label>
    <button
      v-if="condition.clauses.length > 1"
      type="button"
      @click="condition.clauses.splice(i, 1)"
    >
      删除条件
    </button>
  </fieldset>
  <button
    type="button"
    @click="condition.clauses.push({ source: '', operator: 'is_true' })"
  >
    添加条件
  </button>
  <h3>分支</h3>
  <fieldset
    v-for="{ key, title } in branches"
    :key="key"
  >
    <label>{{ title
    }}<select
      v-model="condition[key].action"
      @change="
        condition[key].action === 'skip'
          ? (condition[key].targets = [])
          : delete condition[key].targets
      "
    >
      <option
        v-for="name in [
          'continue',
          'stop_success',
          'stop_failure',
          'stop_skipped',
          'skip',
        ]"
        :key="name"
        :value="name"
        :disabled="name === 'skip' && !later.length"
      >
        {{ names[name] }}
      </option>
    </select></label>
    <template v-if="condition[key].action === 'skip'">
      <label
        v-for="target in later"
        :key="target.id"
        class="flow-check"
      ><input
        v-model="condition[key].targets"
        type="checkbox"
        :value="target.id"
      >{{ target.id }} · {{ target.name }}</label>
      <button
        type="button"
        @click="condition[key].targets = []"
      >
        清空跳过目标
      </button>
    </template>
  </fieldset>
</template>
