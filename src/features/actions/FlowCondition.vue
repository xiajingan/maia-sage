<script setup lang="ts">
import StructuredValue from "../../ui/StructuredValue.vue";
import { composite } from "../../ui/action-values";
import BranchValue from "./BranchValue.vue";
import {
  operatorNames,
  sides,
  continues,
  setExit,
  type Side,
} from "./flow-branches";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import {
  binary,
  comparable,
  type Flow,
  operators,
  type Condition,
  type useActionFlow,
} from "./action-flow";
const props = defineProps<{
  id: string;
  outputs: Flow["outputs"];
  sources: ReturnType<typeof useActionFlow>["sources"];
  describe: (path: string) => string;
  options: ReturnType<ReturnType<typeof useActionFlow>["sources"]>;
  destinations: { id: string; name: string }[];
  caption: (id: string) => string;
}>();
const emit = defineEmits<{ add: [side: Side]; select: [id: string] }>();
const condition = defineModel<Condition>({ required: true });
const names: Record<string, string> = {
  ...operatorNames,
  continue: "继续",
  stop_success: "成功结束",
  stop_failure: "失败结束",
  jump: "回到主流程",
};
function change(key: Side, event: globalThis.Event) {
  const action = (event.target as globalThis.HTMLSelectElement)
    .value as Condition[Side]["action"];
  setExit(condition.value[key], action, props.destinations.at(-1)?.id);
}
function source(path: string) {
  return props.options.find((o) => o.path === path);
}
function reset(clause: Condition["clauses"][number], changed = false) {
  const type = source(clause.source)?.type;
  if (changed)
    clause.operator = operators(
      type,
      source(clause.source)?.nullable,
    )[0] as typeof clause.operator;
  if (binary(clause.operator))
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
    :data-field="'条件 ' + (i + 1)"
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
    <a
      v-if="source(clause.source)"
      href="#flow-drawer"
      class="flow-jump"
      @click.prevent="emit('select', source(clause.source)!.id)"
    >
      查看来源 ↗
    </a>
    <label>比较方式<select
      v-model="clause.operator"
      @change="reset(clause)"
    >
      <option
        v-for="op in operators(
          source(clause.source)?.type,
          source(clause.source)?.nullable,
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
      <label>期望来源<select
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
          :options="
            options.filter(
              (o) =>
                source(clause.source) &&
                comparable(source(clause.source)!, o),
            )
          "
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
    :disabled="condition.clauses.length >= 16"
    @click="condition.clauses.push({ source: '', operator: 'is_true' })"
  >
    添加条件
  </button>
  <h3>分支去向</h3>
  <fieldset
    v-for="{ key, name } in sides"
    :key="key"
    :data-field="name"
  >
    <legend>{{ name }}分支</legend>
    <a
      v-for="s in condition[key].steps"
      :key="s.id"
      class="flow-jump"
      href="#flow-drawer"
      @click.prevent="emit('select', s.id)"
    >
      {{ caption(s.id) }} · {{ s.name || s.id }} ↗
    </a>
    <template v-if="continues(condition[key].steps)">
      <button
        type="button"
        @click="emit('add', key)"
      >
        添加{{ name }}分支步骤
      </button>
      <label>执行完毕后<select
        :value="condition[key].action"
        @change="change(key, $event)"
      >
        <option
          v-for="a in ['continue', 'stop_success', 'stop_failure', 'jump']"
          :key="a"
          :value="a"
          :disabled="a === 'jump' && !destinations.length"
        >
          {{ names[a] }}
        </option>
      </select></label>
      <template v-if="condition[key].action === 'jump'">
        <label>回到主流程<select
          v-model="condition[key].target"
          required
        >
          <option
            v-if="!destinations.some((d) => d.id === condition[key].target)"
            :value="condition[key].target"
            disabled
          >
            目标已失效
          </option>
          <option
            v-for="d in destinations"
            :key="d.id"
            :value="d.id"
          >
            {{ d.name }}
          </option>
        </select></label>
        <label>最多回跳次数<input
          v-model.number="condition[key].limit"
          required
          type="number"
          min="1"
          max="10"
        ></label>
        <small>次数耗尽时失败结束。不能重复提交、发送或外部写入。</small>
      </template>
      <template v-if="condition[key].action === 'stop_success'">
        <button
          type="button"
          @click="emit('select', 'outputs')"
        >
          管理共享输出定义
        </button>
        <BranchValue
          v-for="(out, field) in outputs"
          :key="field"
          :name="name"
          :field="field"
          :output="out"
          :model-value="condition[key]"
          :describe="describe"
          :options="sources(id, out.type, condition[key], true)"
        />
      </template>
      <small v-if="condition[key].action === 'stop_failure'">保留失败步骤和原因，不返回业务成功结果。</small>
    </template>
    <template v-else>
      <small>本分支已在内部判断结束或回跳。</small>
      <button
        v-if="condition[key].action !== 'continue'"
        type="button"
        @click="setExit(condition[key], 'continue')"
      >
        移除不可达的去向及赋值
      </button>
    </template>
  </fieldset>
  <h3>输出说明</h3>
</template>
