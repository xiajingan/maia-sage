<script setup lang="ts" generic="T">
import { computed } from "vue";
import type { Step } from "./action-flow";
import { sides, type Branch } from "./flow-branches";
const props = defineProps<{
  steps: Step[];
  nodes: Map<string, T>;
  canInsert: boolean;
  caption: (id: string) => string;
}>();
const emit = defineEmits<{
  insert: [position: number, steps?: Step[], branch?: Branch, change?: string];
}>();
const destination = (branch: Branch) => {
  switch (branch.action) {
    case "continue":
      return "继续";
    case "run":
      return branch.steps?.length ? "汇合" : "暂无分支步骤";
    case "stop_success":
      return "结束成功";
    case "stop_failure":
      return "结束失败";
    case "stop_skipped":
      return "结束跳过";
    case "skip":
      return (
        "跳过 " + (branch.targets?.map(props.caption).join("、") || "待选步骤")
      );
  }
};
const sequence = computed(() =>
  props.steps.map((step, index) => {
    const lanes =
      step.kind === "condition"
        ? sides.map(({ key }) => {
            const branch = step.condition[key];
            return {
              key,
              name: key === "on_true" ? "是" : "否",
              branch,
              returns: !branch.action.startsWith("stop_"),
            };
          })
        : [];
    return {
      step,
      index,
      lanes,
      ends: lanes.length > 0 && lanes.every((l) => !l.returns),
    };
  }),
);
</script>
<template>
  <div class="flow-path">
    <slot :node="nodes.get('inputs')!" />
    <template
      v-for="{ step, index, lanes, ends } in sequence"
      :key="step.id"
    >
      <div
        class="flow-edge"
        :class="{ disconnected: sequence[index - 1]?.ends }"
      >
        <button
          v-if="canInsert"
          type="button"
          class="insert-node"
          :aria-label="'在第 ' + (index + 1) + ' 步插入'"
          @click="emit('insert', index)"
        >
          <span aria-hidden="true" />
        </button>
      </div>
      <slot :node="nodes.get(step.id)!" />
      <div
        v-if="lanes.length"
        class="flow-fork"
      >
        <div
          v-for="lane in lanes"
          :key="lane.key"
          role="group"
          :aria-label="caption(step.id) + ' · ' + lane.name + '分支'"
          class="flow-lane"
          :class="{ returning: lane.returns }"
        >
          <strong>{{ lane.name }}</strong>
          <template v-if="lane.branch.action === 'run'">
            <template
              v-for="(inner, i) in lane.branch.steps"
              :key="inner.id"
            >
              <div class="flow-edge">
                <button
                  v-if="canInsert"
                  type="button"
                  class="insert-node"
                  :aria-label="
                    caption(step.id) +
                      ' · 在' +
                      lane.name +
                      '分支第 ' +
                      (i + 1) +
                      ' 步插入'
                  "
                  @click="emit('insert', i, lane.branch.steps)"
                >
                  <span aria-hidden="true" />
                </button>
              </div>
              <slot :node="nodes.get(inner.id)!" />
            </template>
          </template>
          <div
            v-if="lane.branch.action === 'run' || canInsert"
            class="flow-edge"
          >
            <button
              v-if="canInsert"
              type="button"
              class="insert-node"
              :aria-label="
                caption(step.id) + ' · 在' + lane.name + '分支末尾插入'
              "
              @click="
                emit(
                  'insert',
                  lane.branch.steps?.length ?? 0,
                  lane.branch.steps ?? [],
                  lane.branch,
                  lane.branch.action === 'run'
                    ? undefined
                    : caption(step.id) +
                      ' · ' +
                      lane.name +
                      '分支将从「' +
                      destination(lane.branch) +
                      '」改为执行分支步骤后汇合。',
                )
              "
            >
              <span aria-hidden="true" />
            </button>
          </div>
          <span :class="{ 'flow-stop': !lane.returns }">{{
            destination(lane.branch)
          }}</span>
        </div>
      </div>
      <small v-if="ends">两侧均结束，不继续执行后续步骤</small>
    </template>
    <small v-if="!steps.length">{{
      canInsert ? "还没有步骤。点击加号选择第一个操作。" : "暂无步骤"
    }}</small>
    <div
      class="flow-edge"
      :class="{ disconnected: sequence.at(-1)?.ends }"
    >
      <button
        v-if="canInsert"
        type="button"
        class="insert-node"
        :aria-label="'在第 ' + (steps.length + 1) + ' 步插入'"
        @click="emit('insert', steps.length)"
      >
        <span aria-hidden="true" />
      </button>
    </div>
    <slot :node="nodes.get('outputs')!" />
  </div>
</template>
