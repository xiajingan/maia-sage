<script setup lang="ts">
import { computed, ref } from "vue";
import Dialog from "primevue/dialog";
import type { Flow, Operation, Step } from "./action-flow";
import { publicOperations } from "./work-labels";

const props = defineProps<{
  flow: Flow;
  operations: Operation[];
  replacing?: Step;
  title: (s: Step) => string;
}>();
const emit = defineEmits<{
  close: [];
  choose: [number, Step["kind"], string];
}>();
const position = ref(
  props.replacing
    ? props.flow.steps.indexOf(props.replacing)
    : props.flow.steps.length,
);
const kind = ref<Step["kind"]>(props.replacing?.kind ?? "operation");
const search = ref("");
const groups = computed(() => {
  const rows = publicOperations(props.operations).filter(
    (op) =>
      op.available &&
      (op.scope === "common" || op.environment === props.flow.environment) &&
      (kind.value !== "loop" || op.retry === "read_only"),
  );
  const groups = [
    { label: "通用操作", items: rows.filter((op) => op.scope === "common") },
    {
      label: "企微专属操作",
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
const canConfirm = computed(
  () =>
    kind.value === "condition" ||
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
              : (groups
                .flatMap((g) => g.items)
                .find((item) => item.id === chosen)?.name ?? chosen)
          }}」。
        </p>
        <p>
          保留步骤标识、名称、分组和说明。原操作的参数、循环与重试配置将清除，请重新核对下游引用。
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
          v-if="!replacing && flow.steps.length"
          class="work-stack"
        >插入位置
          <select v-model.number="position">
            <option :value="0">第一步之前</option>
            <option
              v-for="(s, i) in flow.steps"
              :key="s.id"
              :value="i + 1"
            >
              第 {{ i + 1 }} 步「{{ title(s) }}」之后{{
                i === flow.steps.length - 1 ? "（末尾）" : ""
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
            v-for="item in [
              ['operation', '操作'],
              ['condition', '判断'],
              ['loop', '循环'],
            ] as const"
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
            :disabled="!position || replacing?.kind === 'condition'"
            @click="choose('condition')"
          >
            添加条件判断
          </button>
          <small v-if="!position">判断前需先有一个操作步骤。</small>
        </template>
        <template v-else>
          <small v-if="kind === 'loop'">选择要重复执行的只读操作，再设置循环次数或逐项循环。</small>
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
                (replacing?.kind === kind && replacing.type === item.id) ||
                  (item.id === 'open_qiwei' && position !== 0)
              "
              @click="choose(item.id)"
            >
              {{ item.name }}
              <small v-if="item.id === 'open_qiwei' && position !== 0">只能放在第一步</small>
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
