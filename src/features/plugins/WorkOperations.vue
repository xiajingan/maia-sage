<script setup lang="ts">
import { computed } from "vue";
import StatusText from "../../ui/StatusText.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import { fieldName, typeName, publicOperations } from "./work-labels";
import type { Operation } from "./action-flow";
import "./work-table.css";
const props = defineProps<{ items: Operation[] }>();
const search = defineModel<string>({ default: "" });
const descriptions: Record<string, string> = {
  open_qiwei: "核验当前账号的企业微信窗口",
  cv_locate: "在指定区域内定位模板并返回匹配框",
  cv_contain: "检查指定区域内是否出现模板",
  click: "在已核验的匹配位置点击",
  key_input: "向受控搜索框输入指定按键",
  paste: "在受控搜索框粘贴文本",
  ocr_verify: "识别区域文字并核对期望值",
  llm_recognize: "使用已批准的模型核对区域内容",
};
const groups = computed(() => {
  const map = new Map<string, Operation[]>([["通用", []]]);
  const keyword = search.value.trim().toLowerCase();
  for (const op of publicOperations(props.items)) {
    if (
      ![op.name, op.id, descriptions[op.id]]
        .join(" ")
        .toLowerCase()
        .includes(keyword)
    )
      continue;
    const name =
      op.scope === "common"
        ? "通用"
        : !op.environment || op.environment === "wecom"
          ? "企微专属"
          : op.environment + "专属";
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
  />
  <table
    v-if="groups.length"
    class="work-table"
    aria-label="可用操作"
  >
    <thead>
      <tr>
        <th scope="col">
          操作名称
        </th>
        <th scope="col">
          用途
        </th>
        <th scope="col">
          输入
        </th>
        <th scope="col">
          输出
        </th>
        <th scope="col">
          状态
        </th>
      </tr>
    </thead>
    <tbody
      v-for="[name, ops] in groups"
      :key="name"
    >
      <tr>
        <th
          scope="rowgroup"
          colspan="5"
        >
          <strong>{{ name }}</strong> · {{ ops.length }} 项
        </th>
      </tr>
      <tr
        v-for="op in ops"
        :key="op.id + ':' + op.version"
      >
        <td data-key="操作名称">
          <details>
            <summary>{{ op.name }} · v{{ op.version }}</summary>
            <small>{{
              op.retry === "read_only" ? "可重试只读检查" : "不自动重试"
            }}
              ·
              {{
                op.scope === "common" ? "通用操作" : "仅限已获准的工作环境"
              }}</small>
            <small
              v-for="(input, k) of op.inputs"
              :key="k"
            >{{ fieldName(k) }} · {{ typeName(input.type) }} ·
              {{ input.required ? "必填" : "可选" }}
              {{ input.enum?.join(" / ") }}
              {{
                input.minimum !== undefined
                  ? " · " + input.minimum + " 至 " + input.maximum
                  : ""
              }}</small>
            <small
              v-for="(type, k) of op.outputs"
              :key="k"
            >{{ k }} · {{ type }}</small>
          </details>
        </td>
        <td data-key="用途">
          {{ descriptions[op.id] ?? op.name }}
        </td>
        <td data-key="输入">
          {{ Object.keys(op.inputs).map(fieldName).join("、") || "无需填写" }}
        </td>
        <td data-key="输出">
          {{ Object.keys(op.outputs).map(fieldName).join("、") || "执行状态" }}
        </td>
        <td data-key="状态">
          <div>
            <StatusText
              :label="op.available ? '可选' : '暂不可用'"
              :tone="op.available ? 'success' : 'warning'"
            /><small v-if="!op.available">{{
              op.id === "llm_recognize"
                ? "未配置可用的识别模型"
                : "当前环境未开放"
            }}</small>
          </div>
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
</template>
