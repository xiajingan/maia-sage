<script setup lang="ts">
import { computed, ref } from "vue";
import {
  foregroundIndex,
  foregroundTypes,
  sessionGuard,
} from "./action-entries";
import Dialog from "primevue/dialog";
import { typeName } from "./work-labels";
import { shapeMatches } from "../../ui/action-values";
import type { Action, Flow, Operation, Step } from "./action-flow";

const props = defineProps<{
  flow: Flow;
  fragments?: Action[];
  branchSteps?: Step[];
  affected?: string[];
  operations: Operation[];
  replacing?: Step;
  title: (s: Step) => string;
}>();
const emit = defineEmits<{
  close: [];
  choose: [number, Step["kind"], string];
}>();
const list = computed(() => props.branchSteps ?? props.flow.steps);
const guard =
  props.flow.builtin === "send" &&
  !props.replacing &&
  !props.flow.steps.some((s) => s.id === "verify_foreground");
const session =
  props.flow.builtin &&
  !props.replacing &&
  !props.branchSteps &&
  !list.value.some((s) => s.id === sessionGuard(props.flow));
const position = ref(
  props.replacing
    ? list.value.indexOf(props.replacing)
    : guard
      ? foregroundIndex(props.flow)
      : session
        ? 0
        : list.value.length,
);
const kind = ref<Step["kind"]>(
  props.replacing?.kind === "loop"
    ? "operation"
    : (props.replacing?.kind ?? "operation"),
);
const search = ref("");
const groups = computed(() => {
  const rows = props.operations.filter(
    (op) =>
      op.available &&
      (!(session && position.value === 0) ||
        op.id === "check_session_active") &&
      (props.flow.kind ||
        (session && position.value === 0) ||
        ![
          "cv_text_locate",
          "cv_text_contain",
          "check_session_active",
          "get_session_info",
          "complex_key_input",
        ].includes(op.id)) &&
      (!(guard && position.value === foregroundIndex(props.flow)) ||
        foregroundTypes.includes(op.id)) &&
      (op.scope === "common" || op.environment === props.flow.environment),
  );
  const groups = [
    { label: "通用操作", items: rows.filter((op) => op.scope === "common") },
    {
      label: "环境专属操作",
      items: rows.filter((op) => op.scope === "environment"),
    },
  ];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        [item.name, item.description, item.id]
          .join(" ")
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.items.length);
});
const chosen = ref("");
const pieces = computed(() =>
  (props.fragments ?? []).filter((f) =>
    f.definition.name.includes(search.value.trim()),
  ),
);
const child = computed(() =>
  pieces.value.find((f) => f.id + ":" + f.version === chosen.value),
);
const changes = computed(() => {
  const prior = props.replacing;
  if (prior?.kind !== "action_ref" || !child.value) return [];
  const before = props.fragments?.find(
    (a) =>
      a.id === prior.action_ref.action_id &&
      a.version === prior.action_ref.version,
  );
  if (!before) return ["原版本不可用，请逐项核对输入和输出。"];
  const changes: string[] = [];
  for (const side of ["inputs", "outputs"] as const) {
    const label = side === "inputs" ? "输入" : "输出";
    const from = before.definition[side],
      to = child.value.definition[side];
    for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
      const old = from[key],
        next = to[key];
      const name = label + " " + key;
      if (!next) changes.push(name + " 已移除");
      else if (!old) changes.push(name + " 新增 · " + typeName(next.type));
      else if (
        !shapeMatches(old, next) ||
        (old.required !== false) !== (next.required !== false)
      ) {
        changes.push(
          name +
            " 结构或必需性变更 · " +
            typeName(next.type) +
            (next.required === false ? "（可选）" : "（必需）"),
        );
      }
    }
  }
  return changes.length ? changes : ["输入输出类型和必需性一致。"];
});
const kinds = computed(
  () =>
    [
      ["operation", "操作"],
      ...(props.flow.kind ? [["action_ref", "引用子动作"]] : []),
      ...(props.branchSteps ? [] : [["condition", "判断"]]),
    ] as [Step["kind"], string][],
);
const canConfirm = computed(
  () =>
    kind.value === "condition" ||
    !!child.value ||
    groups.value.some((group) =>
      group.items.some((item) => item.id === chosen.value),
    ),
);
function choose(type: string) {
  if (props.replacing) {
    chosen.value = type;
    return;
  }
  emit("choose", position.value, kind.value, type);
}
</script>
<template>
  <Dialog
    visible
    modal
    :draggable="false"
    :header="replacing ? '更换步骤类型或操作' : '添加步骤'"
    class="work-dialog"
    @update:visible="emit('close')"
  >
    <div class="work-stack step-picker">
      <template v-if="chosen && replacing">
        <p>
          将第 {{ position + 1 }} 步「{{ title(replacing) }}」更换为「{{
            kind === "condition"
              ? "条件判断"
              : child
                ? child.definition.name + " · v" + child.version
                : (groups
                  .flatMap((g) => g.items)
                  .find((item) => item.id === chosen)?.name ?? chosen)
          }}」。
        </p>
        <p>
          保留步骤标识、名称、分组和说明。原步骤的参数、分支与重试配置将清除，请重新核对下游引用。
        </p>
        <ul
          v-if="changes.length"
          aria-label="版本差异"
        >
          <li
            v-for="change in changes"
            :key="change"
          >
            {{ change }}
          </li>
        </ul>
        <p v-if="affected?.length">
          受影响的引用 · {{ affected.join("、") }}
        </p>
        <p
          v-if="!canConfirm"
          role="status"
        >
          操作暂不可用，请重新选择。
        </p>
      </template>
      <template v-else>
        <label
          v-if="!replacing && list.length"
          class="work-stack"
        >插入位置
          <select v-model.number="position">
            <option :value="0">第一步之前</option>
            <option
              v-for="(s, i) in list"
              :key="s.id"
              :value="i + 1"
            >
              第 {{ i + 1 }} 步「{{ title(s) }}」之后{{
                i === list.length - 1 ? "（末尾）" : ""
              }}
            </option>
          </select>
        </label>
        <small v-if="session && position === 0">在第一步前检查会话。添加后使用新版动作格式，会话未就绪时结束，不执行后续步骤。</small>
        <small v-if="guard && position === foregroundIndex(flow)">发送前核验可用图像定位、图像验证或文字验证。添加后将使用新版动作格式，核验未通过不继续发送。</small>
        <div
          class="picker-tabs"
          role="group"
          aria-label="步骤类型"
        >
          <button
            v-for="item in kinds"
            :key="item[0]"
            type="button"
            :aria-pressed="kind === item[0]"
            @click="
              kind = item[0];
              search = '';
            "
          >
            {{ item[1] }}
          </button>
        </div>
        <template v-if="kind === 'condition'">
          <p>根据动作输入或前序结果，分别设置条件满足和不满足时的去向。</p>
          <button
            type="button"
            :disabled="
              (!position && !flow.kind) || replacing?.kind === 'condition'
            "
            @click="choose('condition')"
          >
            添加条件判断
          </button>
          <small v-if="!position && !flow.kind">判断前需先有一个操作步骤。</small>
        </template>
        <section
          v-else-if="kind === 'action_ref'"
          class="picker-group"
        >
          <input
            v-model="search"
            type="search"
            aria-label="搜索子动作"
            placeholder="搜索子动作名称"
          >
          <small>同插件、同工作环境的已发布子动作。选择后固定版本。</small>
          <p
            v-if="!pieces.length"
            role="status"
          >
            暂无匹配的片段。请先发布一个仅作为子动作的定义。
          </p>
          <button
            v-for="a in pieces"
            :key="a.id + ':' + a.version"
            type="button"
            :disabled="
              replacing?.kind === 'action_ref' &&
                replacing.action_ref.action_id === a.id &&
                replacing.action_ref.version === a.version
            "
            @click="choose(a.id + ':' + a.version)"
          >
            {{ a.definition.name }} · v{{ a.version }}
            <small>{{ a.definition.description }}</small>
            <small>输入 ·
              {{ Object.keys(a.definition.inputs).join("、") || "无" }} 输出 ·
              {{ Object.keys(a.definition.outputs).join("、") || "无" }}</small>
          </button>
        </section>
        <template v-else>
          <input
            v-model="search"
            type="search"
            aria-label="搜索步骤操作"
            placeholder="搜索操作名称或用途"
          >
          <p
            v-if="!groups.length"
            role="status"
          >
            没有匹配的可用操作，请调整搜索或更换步骤类型。
          </p>
          <section
            v-for="group in groups"
            :key="group.label"
            class="picker-group"
          >
            <h3>{{ group.label }}</h3>
            <button
              v-for="item in group.items"
              :key="item.id"
              type="button"
              :aria-label="item.name"
              :disabled="
                (replacing?.kind === 'operation' &&
                  replacing.type === item.id) ||
                  (item.firstOnly && (!!branchSteps || position !== 0))
              "
              @click="choose(item.id)"
            >
              {{ item.name }}
              <small v-if="item.firstOnly && (!!branchSteps || position !== 0)">只能放在第一步</small>
              <small v-else-if="item.description">{{ item.description }}</small>
            </button>
          </section>
        </template>
      </template>
    </div>
    <template #footer>
      <button
        v-if="chosen"
        type="button"
        @click="chosen = ''"
      >
        重新选择
      </button>
      <button
        type="button"
        @click="emit('close')"
      >
        取消
      </button>
      <button
        v-if="chosen"
        type="button"
        class="primary"
        :disabled="!canConfirm"
        @click="emit('choose', position, kind, chosen)"
      >
        确认更换
      </button>
    </template>
  </Dialog>
</template>
