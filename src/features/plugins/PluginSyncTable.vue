<script setup lang="ts">
import type { ListPluginSyncResponse } from "maia-mud-client";
import StatusText from "../../ui/StatusText.vue";
import "./work-table.css";
defineProps<{ items: ListPluginSyncResponse["items"]; busy: boolean }>();
defineEmits<{ check: [terminalId: string] }>();
const states: Record<string, string> = {
  pending: "等待同步",
  installing: "安装中",
  installed: "安装成功",
  waiting_client: "等待终端升级",
  failed: "同步失败",
  removing: "移除中",
  removed: "已移除",
  superseded: "已被取代",
  cancelled: "已取消",
  blocked: "暂不可用",
};
</script>
<template>
  <table
    class="work-table"
    aria-label="终端同步状态"
  >
    <thead>
      <tr>
        <th scope="col">
          终端编号
        </th>
        <th scope="col">
          应装版本
        </th>
        <th scope="col">
          实际加载
        </th>
        <th scope="col">
          最近同步
        </th>
        <th scope="col">
          插件版本状态
        </th>
        <th scope="col">
          操作
        </th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="row in items"
        :key="row.terminalId"
      >
        <td data-key="终端编号">
          {{ row.terminalId }}
        </td>
        <td data-key="应装版本">
          {{
            row.desiredVersion == null ? "无需安装" : "v" + row.desiredVersion
          }}
        </td>
        <td data-key="实际加载">
          {{
            row.actualVersion === undefined
              ? "待核对"
              : row.actualVersion === null
                ? "未加载"
                : "v" + row.actualVersion
          }}
        </td>
        <td data-key="最近同步">
          <span v-if="row.operation === 'retain'">补装旧版 · </span>{{ states[row.state] ?? "待核对"
          }}<small v-if="row.reason">{{ row.reason }}</small>
        </td>
        <td data-key="插件版本状态">
          <StatusText
            :label="
              row.ready == null ? '待核对' : row.ready ? '版本已加载' : '版本未就绪'
            "
            :tone="
              row.ready == null ? 'neutral' : row.ready ? 'success' : 'warning'
            "
          />
        </td>
        <td data-key="操作">
          <button
            type="button"
            :disabled="busy"
            :aria-label="'重新核对终端 ' + row.terminalId"
            @click="$emit('check', row.terminalId)"
          >
            重新核对
          </button>
        </td>
      </tr>
    </tbody>
  </table>
</template>
