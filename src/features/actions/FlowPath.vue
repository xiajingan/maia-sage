<script setup lang="ts">
import { computed } from "vue";
import type { Step } from "./action-flow";
import { sides, continues, returns, type Branch } from "./flow-branches";
type Node = {
  id: string;
  name: string;
  num: string;
  timing: string;
  tag: string;
  summary: string;
};
defineSlots<{ default(props: { node: Node }): unknown }>();
const props = defineProps<{
  steps: Step[];
  nodes: Map<string, Node>;
  canInsert: boolean;
  caption: (id: string) => string;
  branch?: Branch;
  owner?: string;
  label?: string;
  side?: string;
}>();
const emit = defineEmits<{
  insert: [position: number, steps?: Step[], branch?: Branch, owner?: string];
  select: [id: string, side: string];
}>();
function insert(position: number) {
  emit(
    "insert",
    position,
    props.branch ? props.steps : undefined,
    props.branch,
    props.owner,
  );
}
function destination(b: Branch) {
  if (b.action === "jump")
    return (
      "↶ 回到" +
      props.caption(b.target ?? "") +
      " · 最多 " +
      (b.limit ?? 1) +
      " 次，耗尽失败"
    );
  if (b.action === "stop_success") return "✓ 成功结束";
  if (b.action === "stop_failure")
    return "✕ 失败结束 · " + (props.label ?? "分支");
  return "继续";
}
// A path takes as many columns as its widest simultaneous fork.
function columns(steps: Step[] = []): number {
  if (!steps.length) return 0.5;
  return steps.reduce((width, step) =>
    step.kind === "condition"
      ? Math.max(width, columns(step.condition.on_true.steps) + columns(step.condition.on_false.steps))
      : width, 1);
}
const edges = computed(() =>
  [...props.steps, undefined].map((step, i) => {
    const before = props.steps[i - 1];
    const afterCondition = before?.kind === "condition";
    const name = afterCondition
      ? "在判断 " + props.nodes.get(before.id)?.num + " 之后 · 在上层添加"
      : props.branch
        ? props.label +
          " · " +
          (step
            ? "在 " + props.caption(step.id) + " 之前插入"
            : "在本分支末尾插入")
        : "在第 " + (i + 1) + " 步插入";
    return {
      step,
      name,
      afterCondition,
      reachable: continues(props.steps.slice(0, i)),
    };
  }),
);
</script>
<template>
  <div class="flow-path">
    <slot
      v-if="!branch"
      :node="nodes.get('inputs')!"
    />
    <template
      v-for="({ step, name, afterCondition, reachable }, i) in edges"
      :key="step?.id ?? '$end'"
    >
      <div
        v-if="reachable"
        class="flow-edge"
      >
        <button
          v-if="canInsert"
          type="button"
          class="insert-node"
          :class="{ upper: afterCondition }"
          :aria-label="name"
          :title="name"
          @click="insert(i)"
        >
          <span aria-hidden="true" /><small v-if="afterCondition">在上层添加</small>
        </button>
      </div>
      <small
        v-else-if="afterCondition"
        class="flow-closed"
      >两侧均结束或回跳，无法在此追加步骤。</small>
      <template v-if="step">
        <slot :node="nodes.get(step.id)!" />
        <div
          v-if="step.kind === 'condition'"
          class="flow-fork"
        >
          <div
            v-for="lane in sides"
            :key="lane.key"
            role="group"
            class="flow-lane"
            :class="{ returning: returns(step.condition[lane.key]) }"
            :style="{
              '--columns': columns(step.condition[lane.key].steps),
              '--opposite': columns(step.condition[lane.key === 'on_true' ? 'on_false' : 'on_true'].steps),
            }"
            :aria-label="caption(step.id) + ' · ' + lane.name + '分支'"
          >
            <strong><span v-if="branch">{{ nodes.get(step.id)?.num }} · </span>{{ lane.name }}</strong>
            <FlowPath
              :steps="step.condition[lane.key].steps ?? []"
              :branch="step.condition[lane.key]"
              :owner="step.id"
              :side="lane.name"
              :label="caption(step.id) + ' · ' + lane.name + '分支'"
              :nodes="nodes"
              :caption="caption"
              :can-insert="canInsert && reachable"
              @insert="(pos, group, b, id) => emit('insert', pos, group, b, id)"
              @select="(id, sideName) => emit('select', id, sideName)"
            >
              <template #default="{ node }">
                <slot :node="node" />
              </template>
            </FlowPath>
          </div>
        </div>
      </template>
      <button
        v-else-if="branch && owner && reachable"
        class="flow-stop"
        :aria-label="destination(branch)"
        :class="branch.action"
        type="button"
        @click="emit('select', owner, side!)"
      >
        {{ branch.action === "stop_failure" ? "✕ 失败结束" : destination(branch) }}
      </button>
      <slot
        v-else-if="!branch"
        :node="nodes.get('outputs')!"
      />
    </template>
  </div>
</template>
