<script setup lang="ts">
import { computed, ref, watch } from "vue";
import StatusText from "../../ui/StatusText.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import { fieldName, publicOperations, outputLabel, terminalRequirement } from "./work-labels";
import type { Operation } from "./action-flow";
import WorkOperationDetail from "./WorkOperationDetail.vue";
import "../../ui/work-table.css";
import "./work-operations.css";

const props = defineProps<{ items: Operation[] }>();
const search = defineModel<string>({ default: "" });
const selected = ref("");
const key = (op: Operation) =>
  [op.scope, op.environment, op.id, op.version].join("/");
const items = computed(() => publicOperations(props.items));
const current = computed(() =>
  items.value.find((op) => key(op) === selected.value),
);
watch(current, (op) => {
  if (!op) selected.value = "";
});
function groupName(op: Operation) {
  if (op.scope === "common") return "通用";
  if (op.environment === "windows") return "Windows 桌面";
  return !op.environment || op.environment === "wecom"
    ? "企微专属"
    : (op.environment ?? "工作环境") + "专属";
}
function help(op: Operation) {
  return op.description || op.category || "查看操作详情了解参数与执行要求。";
}
function fields(op: Operation, side: "inputs" | "outputs") {
  return Object.keys(op[side]).map((k) =>
    side === "outputs"
      ? outputLabel(k, op.id)
      : k === "threshold"
        ? "二值化阈值"
        : fieldName(k),
  );
}
const groups = computed(() => {
  const map = new Map<string, Operation[]>([["通用", []]]);
  const keyword = search.value.trim().toLowerCase();
  for (const op of items.value) {
    const name = groupName(op);
    const terms = [
      op.name,
      op.id,
      name,
      op.category,
      help(op),
      ...Object.keys(op.inputs),
      ...Object.keys(op.outputs),
      ...fields(op, "inputs"),
      ...fields(op, "outputs"),
    ];
    if (!terms.join(" ").toLowerCase().includes(keyword)) continue;
    if (!map.has(name)) map.set(name, []);
    map.get(name)!.push(op);
  }
  return Array.from(map).filter(([, ops]) => ops.length);
});
</script>
<template>
  <ListToolbar
    v-model="search"
    label="查找可用操作"
    search-label="搜索操作名称"
    :count="groups.reduce((n, [, g]) => n + g.length, 0) + ' 项'"
  >
    <template #actions>
      <slot />
    </template>
  </ListToolbar>
  <p v-if="items.length && !items.some(item => item.environment === 'wecom')">
    查看企微操作需要接入企业微信，并具备对应的使用权限。
  </p>
  <table
    v-if="groups.length"
    class="work-table operation-index"
    aria-label="可用操作"
  >
    <thead>
      <tr>
        <th scope="col">
          操作名称
        </th>
        <th scope="col">
          使用说明
        </th>
        <th scope="col">
          输入参数
        </th>
        <th scope="col">
          输出结果
        </th>
        <th scope="col">
          状态
        </th>
        <th scope="col">
          详情
        </th>
      </tr>
    </thead>
    <tbody
      v-for="[name, ops] in groups"
      :key="name"
    >
      <tr class="operation-band">
        <th
          scope="rowgroup"
          colspan="6"
        >
          <div>
            <strong>{{ name }}</strong><span>{{ ops.length }} 项</span>
            <small>{{
              name === "通用"
                ? "可以在不同工作环境的动作中使用"
                : name === "Windows 桌面"
                  ? "仅适用于已授权的 Windows 应用窗口"
                  : "仅在已接入且有查看权限的工作环境中提供"
            }}</small>
          </div>
        </th>
      </tr>
      <tr
        v-for="op in ops"
        :key="key(op)"
      >
        <td data-key="操作名称">
          <button
            class="text-action"
            type="button"
            aria-haspopup="dialog"
            @click="selected = key(op)"
          >
            {{ op.name }} · v{{ op.version }}
          </button>
          <small>{{ op.category ?? op.id }}</small>
        </td>
        <td data-key="使用说明">
          {{ help(op) }}
          <small v-if="op.available && terminalRequirement(op.id)">{{ terminalRequirement(op.id) }}</small>
        </td>
        <td data-key="输入参数">
          {{ fields(op, "inputs").join("、") || "无需填写" }}
        </td>
        <td data-key="输出结果">
          {{ fields(op, "outputs").join("、") || "执行状态" }}
        </td>
        <td data-key="状态">
          <div>
            <StatusText
              :label="op.available ? '可选' : '暂不可用'"
              :tone="op.available ? 'success' : 'warning'"
            />
            <small v-if="!op.available">{{
              op.reason === "MODEL_UNAVAILABLE"
                ? "未配置可用的识别模型"
                : "当前环境未开放"
            }}</small>
          </div>
        </td>
        <td data-key="详情">
          <button
            class="text-action"
            type="button"
            aria-haspopup="dialog"
            :aria-label="'查看' + op.name + '详情'"
            @click="selected = key(op)"
          >
            详情 →
          </button>
        </td>
      </tr>
    </tbody>
  </table>
  <p
    v-else
    role="status"
  >
    {{ search ? "没有匹配项，请调整搜索。" : "暂无可见操作。" }}
  </p>
  <WorkOperationDetail
    v-if="current"
    :op="current"
    :scope="groupName(current)"
    @close="selected = ''"
  />
</template>
