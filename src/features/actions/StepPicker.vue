<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref } from "vue";
import { continues, type Branch } from "./flow-branches";
import Dialog from "primevue/dialog";
import { fieldName, operationGroups, typeName } from "./work-labels";
import { shapeMatches } from "../../ui/action-values";
import type {
  Action,
  Flow,
  Operation,
  OperationImpact,
  Step,
} from "./action-flow";

const props = defineProps<{
  flow: Flow;
  fragments?: Action[];
  branchSteps?: Step[];
  affected?: string[];
  operations: Operation[];
  replacing?: Step;
  initialOperation?: string;
  initialPosition?: number;
  branch?: Branch;
  canJump?: boolean;
  previewOperation: (id: string, type: string) => OperationImpact | undefined;
  caption: (id: string) => string;
  title: (s: Step) => string;
}>();
const emit = defineEmits<{
  close: [];
  exit: [action: Branch["action"]];
  choose: [number, Step["kind"], string];
}>();
const list = computed(() => props.branchSteps ?? props.flow.steps);
const position = ref(
  props.replacing
    ? list.value.indexOf(props.replacing)
    : (props.initialPosition ?? list.value.length),
);
const kind = ref<Step["kind"]>(props.replacing?.kind ?? "operation");
const search = ref("");
const groups = computed(() =>
  operationGroups(props.operations, props.flow, search.value),
);
const chosen = ref(props.initialOperation ?? "");
const impact = computed(() =>
  chosen.value &&
  props.replacing?.kind === "operation" &&
  kind.value === "operation"
    ? props.previewOperation(props.replacing.id, chosen.value)
    : undefined,
);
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
      ["action_ref", "引用子动作"],
      ["condition", "判断"],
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
    :header="
      initialOperation && chosen
        ? '确认更换操作'
        : replacing
          ? '更换步骤类型或操作'
          : '添加步骤'
    "
    class="work-dialog"
    @update:visible="emit('close')"
  >
    <div class="work-stack step-picker">
      <template v-if="chosen && replacing">
        <p>
          将{{ caption(replacing.id) }}「{{ title(replacing) }}」更换为「{{
            kind === "condition"
              ? "条件判断"
              : child
                ? child.definition.name + " · v" + child.version
                : (groups
                  .flatMap((g) => g.items)
                  .find((item) => item.id === chosen)?.name ?? chosen)
          }}」。
        </p>
        <template v-if="impact">
          <p>保留步骤标识、名称、等待和兼容的同名映射。</p>
          <p v-if="impact.removed.length">
            将移除输入映射 · {{ impact.removed.map(fieldName).join("、") }}
          </p>
          <p v-if="impact.clearsRetry">
            新操作不支持重试，将清除重试设置。
          </p>
          <p v-if="impact.invalid.length">
            以下引用将失效，请在发布前重新设置。
          </p>
          <RecordList
            v-if="impact.invalid.length"
            compact
          >
            <RecordItem
              v-for="item in impact.invalid"
              :key="item.id + ':' + item.field"
            >
              {{ caption(item.id) }} · {{ fieldName(item.field) }}
            </RecordItem>
          </RecordList>
        </template>
        <p v-else>
          保留步骤标识、名称、分组和说明。原步骤的参数、分支与重试配置将清除，请重新核对下游引用。
        </p>
        <RecordList
          v-if="changes.length"
          compact
          aria-label="版本差异"
        >
          <RecordItem
            v-for="change in changes"
            :key="change"
          >
            {{ change }}
          </RecordItem>
        </RecordList>
        <p v-if="!impact && affected?.length">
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
        <fieldset
          v-if="branch && position === list.length"
          class="work-stack"
        >
          <legend>本分支执行完毕后</legend>
          <div class="actions">
            <button
              type="button"
              @click="emit('exit', 'continue')"
            >
              继续
            </button>
            <button
              type="button"
              @click="emit('exit', 'stop_success')"
            >
              成功结束
            </button>
            <button
              type="button"
              @click="emit('exit', 'stop_failure')"
            >
              失败结束
            </button>
            <button
              type="button"
              :disabled="!canJump"
              @click="emit('exit', 'jump')"
            >
              回到主流程
            </button>
          </div>
          <small v-if="!canJump">最外层判断之前没有可回跳的主流程步骤。</small>
        </fieldset>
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
              :disabled="!continues(list.slice(0, i + 1))"
            >
              {{ caption(s.id) }}「{{ title(s) }}」之后{{
                i === list.length - 1 ? "（末尾）" : ""
              }}
            </option>
          </select>
        </label>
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
            :disabled="replacing?.kind === 'condition'"
            @click="choose('condition')"
          >
            添加条件判断
          </button>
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
          <small>同工作环境的已发布子动作。选择后固定版本。</small>
          <p
            v-if="!pieces.length"
            role="status"
          >
            暂无匹配的片段。请先发布一个仅作为子动作的定义。
          </p>
          <RecordList
            v-if="pieces.length"
            aria-label="子动作"
          >
            <RecordItem
              v-for="a in pieces"
              :key="a.id + ':' + a.version"
            >
              <button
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
            </RecordItem>
          </RecordList>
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
            <RecordList :aria-label="group.label">
              <RecordItem
                v-for="item in group.items"
                :key="item.id"
              >
                <button
                  type="button"
                  :aria-label="item.name"
                  :disabled="
                    replacing?.kind === 'operation' && replacing.type === item.id
                  "
                  @click="choose(item.id)"
                >
                  {{ item.name }}
                  <small v-if="item.description">{{ item.description }}</small>
                </button>
              </RecordItem>
            </RecordList>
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
