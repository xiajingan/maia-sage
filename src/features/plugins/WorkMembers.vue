<script setup lang="ts">
import { shallowRef } from "vue";
import { regionSummary } from "./region-percent";
import Dialog from "primevue/dialog";
import LatestExecution from "./LatestExecution.vue";
import StatusText from "../../ui/StatusText.vue";
import { fieldName, typeName } from "./work-labels";
import { systemEntries } from "./action-entries";
import { sectionPath, type PluginAuthoringArea } from "./plugin-route";
import type { ListWorkMembersResponse } from "maia-mud-client";
import "./work-table.css";
type Row = ListWorkMembersResponse["items"][number];
const props = defineProps<{
  workspaceId: string;
  section: PluginAuthoringArea;
  items: Row[];
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, path: string];
  records: [row: Row];
}>();
const preview = shallowRef<Row>();
function path(row: Row) {
  return sectionPath(props.workspaceId, props.section, row.pluginId, row.id);
}
const headers = {
  actions: [
    "动作名称",
    "插件 / 版本",
    "工作环境",
    "输入",
    "输出",
    "最近执行",
    "操作",
  ],
  resources: [
    "预览",
    "资源名称",
    "插件 / 版本",
    "类型",
    "适配条件",
    "当前引用",
    "操作",
  ],
};
function fields(row: Row, key: "inputs" | "outputs") {
  return Object.entries(row[key] ?? {}).map(
    ([name, item]) =>
      (row.inputs?.[name]?.label && key === "inputs"
        ? row.inputs[name]!.label
        : fieldName(name)) +
      " · " +
      typeName(item.type),
  );
}
</script>
<template>
  <table
    class="work-table"
    :aria-label="section === 'actions' ? '动作列表' : '资源列表'"
  >
    <thead>
      <tr>
        <th
          v-for="label in headers[section]"
          :key="label"
          scope="col"
        >
          {{ label }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="row in items"
        :key="row.id"
      >
        <td
          v-if="section === 'resources'"
          data-key="预览"
        >
          <button
            v-if="row.thumbnail || row.region"
            :aria-label="'预览 ' + row.name"
            @click="preview = row"
          >
            <img
              v-if="row.thumbnail"
              :src="'data:image/png;base64,' + row.thumbnail"
              alt=""
            >
            <svg
              v-else-if="row.region"
              aria-hidden="true"
              viewBox="0 0 100 60"
            >
              <rect
                width="100"
                height="60"
                fill="var(--color-line)"
              />
              <rect
                :x="row.region.x_ratio * 100"
                :y="row.region.y_ratio * 60"
                :width="row.region.w_ratio * 100"
                :height="row.region.h_ratio * 60"
                fill="var(--color-action)"
              />
            </svg>
          </button><a
            v-else-if="row.builtinSource"
            :href="path(row)"
            @click="emit('open', $event, path(row))"
          >查看原图</a><span v-else>无预览</span>
        </td>
        <td data-key="名称">
          <div>
            <strong>{{ row.name }}</strong><small v-if="row.baseline?.template">内置
              {{
                row.baseline.branches.map((b) => "v" + b.version).join(" / ")
              }}
              · 初始版本</small><small v-else-if="row.builtinSource">初始资源 · v{{ row.version }} · 可引用</small><small v-else>{{ row.version ? "v" + row.version : row.userVersion ? "尚未打包" : "从未发布"
            }}{{ row.builtin ? " · 内置" : "" }}</small>
            <StatusText
              v-if="row.userVersion"
              :label="'用户 v' + row.userVersion + ' 待打包'"
              tone="warning"
            />
            <small
              v-if="row.actionKind === 'sub_action' && row.references?.length"
            >调用方 ·
              {{ row.references.map((r) => r.name).join("、") }}</small>
            <StatusText
              v-if="row.hasDraft"
              :label="row.move ? '拟移至 ' + row.move.pluginId : '有草稿'"
              tone="warning"
            />
          </div>
        </td>
        <td data-key="插件 / 版本">
          <div>
            {{ row.pluginId
            }}<small>{{
              row.versionLabel?.replace(row.pluginId + "-", "") ??
                (row.publishedVersion ? "v" + row.publishedVersion : "从未发布")
            }}</small>
          </div>
        </td>
        <template v-if="section === 'actions'">
          <td data-key="工作环境">
            <div>
              {{ row.environment === "windows" ? "Windows 通用" : "企业微信" }}<small>{{
                row.actionKind === "sub_action"
                  ? "子动作 · 仅供引用"
                  : row.builtin
                    ? systemEntries[row.builtin].entry
                    : "普通任务"
              }}</small>
            </div>
          </td>
          <td
            v-for="key in ['inputs', 'outputs'] as const"
            :key="key"
            :data-key="key === 'inputs' ? '输入' : '输出'"
          >
            <div>
              {{
                fields(row, key).slice(0, 2).join("、") ||
                  (key === "inputs" ? "无需填写" : "执行状态")
              }}
              <details v-if="fields(row, key).length > 2">
                <summary>其余 {{ fields(row, key).length - 2 }} 项</summary>
                {{ fields(row, key).slice(2).join("、") }}
              </details>
            </div>
          </td>
          <td data-key="最近执行">
            <div>
              <LatestExecution
                v-if="row.version"
                :execution="row.latestExecution"
                :workspace-id="workspaceId"
              /><small v-else>未发布</small>
              <button
                v-if="
                  row.version && row.latestExecution?.status !== 'forbidden'
                "
                class="text-action"
                :aria-label="'执行记录 ' + row.name"
                @click="emit('records', row)"
              >
                执行记录
              </button>
            </div>
          </td>
        </template>
        <template v-else>
          <td data-key="类型">
            {{
              row.resourceType === "image"
                ? "图片模板 · " + (row.variantCount ?? 0) + " 张"
                : "识别区域"
            }}
          </td>
          <td data-key="适配条件">
            <div>
              {{ row.applicationVersion ?? "不限企微版本"
              }}<small>{{ row.dpi ? row.dpi + " DPI" : "不限 DPI" }}</small>
            </div>
          </td>
          <td data-key="当前引用">
            {{
              row.references?.map((r) => r.name).join("、") || "暂无可见引用"
            }}
          </td>
        </template>
        <td data-key="操作">
          <a
            :aria-label="
              (row.canManage && !row.builtinSource ? '编辑 ' : '查看 ') +
                row.name
            "
            :href="path(row)"
            :data-list-action="path(row)"
            @click="emit('open', $event, path(row))"
          >{{ row.canManage && !row.builtinSource ? "编辑" : "查看" }}</a>
        </td>
      </tr>
    </tbody>
  </table>
  <Dialog
    modal
    :visible="!!preview"
    :header="preview?.name"
    class="work-dialog"
    @update:visible="preview = undefined"
  >
    <small v-if="preview?.builtinSource">内置资源 · {{ preview.builtinSource.file }}</small>
    <img
      v-if="preview?.thumbnail"
      class="work-preview"
      :src="'data:image/png;base64,' + preview.thumbnail"
      :alt="preview.name"
    >
    <template v-if="preview?.region">
      <svg
        role="img"
        aria-label="区域比例"
        viewBox="0 0 100 60"
      >
        <rect
          width="100"
          height="60"
          fill="var(--color-line)"
        />
        <rect
          :x="preview.region.x_ratio * 100"
          :y="preview.region.y_ratio * 60"
          :width="preview.region.w_ratio * 100"
          :height="preview.region.h_ratio * 60"
          fill="var(--color-action)"
        />
      </svg>
      <p>
        {{ regionSummary(preview.region) }}
      </p>
    </template>
  </Dialog>
</template>
