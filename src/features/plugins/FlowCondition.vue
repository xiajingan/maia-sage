<script setup lang="ts">
import StructuredValue from "../../ui/StructuredValue.vue";
import { composite } from "../../ui/action-values";
import { ref } from "vue";
import ParameterDialog from "./ParameterDialog.vue";
import BranchValue from "./BranchValue.vue";
import { sides, type Side } from "./flow-branches";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import {
  canonicalPath,
  operators,
  type Condition,
  type useActionFlow,
} from "./action-flow";
const props = defineProps<{
  composed?: boolean;
  id?: string;
  sources?: ReturnType<typeof useActionFlow>["sources"];
  describe?: (path: string) => string;
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  later: { id: string; name: string }[];
}>();
const emit = defineEmits<{ add: [side: Side]; select: [id: string] }>();
const condition = defineModel<Condition>({ required: true });
const merging = ref(false);
const pending = ref<{ key: Side; action: Condition[Side]["action"] }>();
function change(
  key: Side,
  action: Condition[Side]["action"],
  confirmed = false,
) {
  const previous = condition.value[key];
  if (
    !confirmed &&
    (previous.steps?.length ||
      Object.keys(previous.output_mapping ?? {}).length)
  ) {
    pending.value = { key, action };
    return;
  }
  pending.value = undefined;
  condition.value[key] =
    action === "run"
      ? { action, steps: [] }
      : action === "skip"
        ? { action, targets: [] }
        : { action };
}
function remove(field: string) {
  delete condition.value.outputs?.[field];
  for (const { key } of sides)
    delete condition.value[key].output_mapping?.[field];
}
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
  contains: "包含",
  run: "执行分支步骤后汇合",
  continue: "继续",
  skip: "跳过指定步骤",
  stop_success: "结束 · 成功",
  stop_failure: "结束 · 失败",
  stop_skipped: "结束 · 跳过",
};
function source(path: string) {
  return props.options.find((o) => o.path === canonicalPath(path));
}
function reset(clause: Condition["clauses"][number], changed = false) {
  const type = source(clause.source)?.type;
  if (changed) clause.operator = operators(type)[0] as typeof clause.operator;
  if (clause.operator === "equals" || clause.operator === "contains")
    clause.expected =
      type === "array"
        ? { kind: "literal", value: [] }
        : type === "object"
          ? { kind: "literal", value: {} }
          : type === "boolean"
            ? true
            : type === "string"
              ? ""
              : 0;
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
      <FlowSourceOptions
        :options="options"
        :describe="describe"
        :selected="clause.source"
      /></select></label>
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
        v-for="op in operators(source(clause.source)?.type).filter(
          (op) => composed || op !== 'contains',
        )"
        :key="op"
        :value="op"
      >
        {{ names[op] }}
      </option>
    </select></label>
    <template
      v-if="clause.operator === 'equals' || clause.operator === 'contains'"
    >
      <label v-if="composed">期望来源<select
        :value="
          typeof clause.expected === 'object' &&
            clause.expected.kind === 'ref'
            ? clause.expected.value
            : 'literal'
        "
        @change="
          ($event.target as HTMLSelectElement).value === 'literal'
            ? reset(clause)
            : (clause.expected = {
              kind: 'ref',
              value: ($event.target as HTMLSelectElement).value,
            })
        "
      >
        <option value="literal">常量</option>
        <FlowSourceOptions
          :options="sources?.(id!, source(clause.source)?.type) ?? []"
          :describe="describe"
          :selected="
            typeof clause.expected === 'object' &&
              clause.expected.kind === 'ref'
              ? clause.expected.value
              : undefined
          "
        /></select></label>
      <StructuredValue
        v-if="
          typeof clause.expected === 'object' &&
            clause.expected.kind === 'literal' &&
            composite(source(clause.source)?.type ?? '')
        "
        v-model="clause.expected.value"
        :shape="source(clause.source)!"
        label="期望值"
      />
      <label v-if="typeof clause.expected !== 'object'">期望值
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
    </template>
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
  <template v-if="composed">
    <div class="flow-bar">
      <h3>汇合输出</h3>
      <button
        type="button"
        :disabled="Object.keys(condition.outputs ?? {}).length >= 32"
        @click="merging = true"
      >
        添加汇合输出
      </button>
    </div>
    <small>每条返回主线的分支分别赋值。分支内的步骤结果仅在本侧可用。</small>
    <ParameterDialog
      v-if="merging"
      merge
      composed
      :inputs="false"
      :keys="Object.keys(condition.outputs ?? {})"
      :options="[]"
      :describe="describe ?? ((v) => v)"
      @close="merging = false"
      @add-merge="
        (key, val) => {
          (condition.outputs ??= {})[key] = val;
          merging = false;
        }
      "
    />
    <fieldset
      v-for="(out, field) in condition.outputs"
      :key="field"
    >
      <legend>{{ field }}</legend>
      <label>说明<input
        v-model.trim="out.description"
        maxlength="512"
        @change="!out.description && delete out.description"
      ></label>
      <label class="flow-check"><input
        type="checkbox"
        :checked="out.required !== false"
        @change="out.required = ($event.target as HTMLInputElement).checked"
      >必需输出</label>
      <button
        type="button"
        @click="remove(field)"
      >
        移除汇合输出及两侧赋值
      </button>
    </fieldset>
    <fieldset
      v-for="{ key, name } in sides"
      :key="key"
      :data-field="name"
    >
      <legend>{{ name }}分支</legend>
      <label>{{ name }}后<select
        :value="condition[key].action"
        @change="
          (event) => {
            const el = event.target as HTMLSelectElement;
            const action = el.value as Condition[Side]['action'];
            el.value = condition[key].action;
            change(key, action);
          }
        "
      >
        <option
          v-for="act in ['continue', 'run', 'stop_success', 'stop_failure']"
          :key="act"
          :value="act"
        >
          {{ names[act] }}
        </option>
      </select></label>
      <div
        v-if="pending?.key === key"
        class="work-stack"
        role="alert"
      >
        更换去向会清除本侧步骤及汇合赋值。
        <button
          type="button"
          @click="change(key, pending.action, true)"
        >
          确认更换去向
        </button>
        <button
          type="button"
          @click="pending = undefined"
        >
          取消
        </button>
      </div>
      <template v-if="condition[key].action === 'run'">
        <button
          v-for="(s, i) in condition[key].steps"
          :key="s.id"
          type="button"
          class="text-action"
          @click="emit('select', s.id)"
        >
          {{ i + 1 }} · {{ s.name || s.id }} ↗
        </button>
        <button
          type="button"
          @click="emit('add', key)"
        >
          添加{{ name }}分支步骤
        </button>
      </template>
      <template
        v-if="
          condition[key].action === 'continue' ||
            condition[key].action === 'run'
        "
      >
        <BranchValue
          v-for="(out, field) in condition.outputs"
          :key="field"
          :name="name"
          :output="out"
          :model-value="condition[key]"
          :field="field"
          :describe="describe"
          :options="
            sources?.(id!, out.type, condition[key], out.required === false) ??
              []
          "
        />
      </template>
    </fieldset>
  </template>
  <template v-else>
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
</template>
