<script setup lang="ts">
import { useTemplateRef } from "vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import ResourceRow from "../../ui/ResourceRow.vue";
import StatusText from "../../ui/StatusText.vue";
import { withPaginationFocus } from "../../ui/pagination-focus";
import { ownsPluginInstallTarget, type PluginInstallationsPanelState } from "./plugin-installations";

const props = defineProps<{ panel: PluginInstallationsPanelState }>();
const { selected, installations, terminals, progress, statusCursor, canWrite, canReplay, submitting, message, unknown } = props.panel;
const { result, busy, failure } = progress;
const panelElement = useTemplateRef("panelElement");
type Installation = NonNullable<typeof result.value>["items"][number];
const reasonLabels: Record<string, string> = {
  asset_integrity_invalid: "插件资产完整性校验失败",
  signature_invalid: "插件签名核验失败",
  manifest_invalid: "插件清单无效",
  celt_incompatible: "当前 Celt 版本不兼容",
  executor_unavailable: "所需执行器不可用",
  resource_invalid: "资源无法加载",
  resource_decoder_unavailable: "资源解码组件不可用",
  action_invalid: "动作定义无效",
  storage_full: "终端存储空间不足",
  storage_invalid: "终端无法写入插件存储",
  bundle_incomplete: "插件制品下载不完整",
  bundle_too_large: "插件包超过终端限制",
  reference_mismatch: "插件包与期望版本不匹配",
  version_conflict: "版本与终端已保留的制品冲突",
  version_stale: "终端已保留更高版本",
  superseded: "终端已安排另一版本",
};
function label(item: Installation) {
  switch (item.state) {
    case "installed": return { label: "已安装", tone: "success" } as const;
    case "installing": return { label: "安装中", tone: "info" } as const;
    case "waiting_client": return { label: "等待 Celt 升级", tone: "warning" } as const;
    case "failed": return { label: "安装失败", tone: "danger" } as const;
    case "pending": {
      if (item.reason === "waiting_execution") return { label: "等待当前执行结束", tone: "info" } as const;
      const offline = terminals.value.get(item.terminalId)?.connection === "offline";
      return { label: offline ? "等待上线后安装" : "等待终端领取", tone: "info" } as const;
    }
  }
}
function terminalName(id: string) {
  const terminal = terminals.value.get(id);
  return terminal?.displayName ?? terminal?.hostname ?? "终端 " + id;
}
function failedReason(reason?: string) {
  return reason && Object.hasOwn(reasonLabels, reason) ? reasonLabels[reason] : "终端未确认安装成功";
}
function retry(terminalId: string) {
  return withPaginationFocus(
    () => props.panel.retry(terminalId),
    () => panelElement.value,
    "plugin-refresh",
  );
}
function refresh(cursor?: string | null) {
  return withPaginationFocus(
    () => cursor === undefined && unknown.value ? props.panel.check() : props.panel.refresh(cursor),
    () => panelElement.value,
    cursor === undefined ? "plugin-refresh" : undefined,
  );
}
function replay() {
  return withPaginationFocus(props.panel.replay, () => panelElement.value, "plugin-refresh");
}
</script>

<template>
  <section
    v-if="selected"
    id="plugin-install-progress"
    ref="panelElement"
    class="panel feature-section notice plugin-install-results"
    aria-labelledby="plugin-install-status"
    :aria-busy="busy || submitting"
    tabindex="-1"
  >
    <h2 id="plugin-install-status">
      逐台安装状态
    </h2>
    <p>{{ selected.id }} · v{{ selected.version }} · 最低 Celt {{ selected.minCeltVersion }}</p>
    <div class="actions">
      <button
        v-if="failure !== 'denied'"
        type="button"
        data-list-action="plugin-refresh"
        :disabled="busy || submitting"
        @click="refresh()"
      >
        {{ unknown ? "核对本次安装提交" : "刷新安装状态" }}
      </button>
      <button
        v-if="canReplay"
        type="button"
        @click="replay"
      >
        重试原安装提交
      </button>
    </div>
    <p
      v-if="message"
      role="status"
    >
      {{ message }}
    </p>
    <p
      v-if="busy && !result"
      role="status"
    >
      正在读取安装状态…
    </p>
    <p
      v-else-if="failure === 'denied'"
      role="alert"
    >
      当前无权查看此版本的安装状态。
    </p>
    <p
      v-else-if="failure === 'unavailable'"
      role="alert"
    >
      暂时无法读取安装状态，请重试。
    </p>
    <p
      v-else-if="result && !installations.size"
      role="status"
    >
      {{ statusCursor ? "当前页没有可查看的安装记录。" : "暂无可查看的安装记录。" }}
    </p>
    <template v-else-if="installations.size">
      <ul class="plugin-install-items">
        <li
          v-for="item in installations.values()"
          :key="item.terminalId"
        >
          <ResourceRow>
            <template #identity>
              <strong>{{ terminalName(item.terminalId) }}</strong>
            </template>
            <template #status>
              <StatusText v-bind="label(item)" />
              <p v-if="item.state === 'failed'">
                {{ failedReason(item.reason) }}
              </p>
              <p v-if="item.state === 'waiting_client'">
                需要 Celt {{ item.minCeltVersion }} 或更新版本。
              </p>
            </template>
            <template #metadata>
              <div>期望 Plugin v{{ item.pluginVersion }}</div>
              <div>实际 Plugin {{ item.actualPluginVersion === undefined ? "待确认" : "v" + item.actualPluginVersion }}</div>
              <div>Celt {{ terminals.get(item.terminalId)?.celtVersion ?? "待确认" }}</div>
            </template>
            <template #actions>
              <button
                v-if="item.state === 'failed' && item.reason !== 'superseded' && ownsPluginInstallTarget(terminals.get(item.terminalId)) && !unknown"
                type="button"
                :disabled="!canWrite || busy"
                :aria-label="'重新安装 ' + terminalName(item.terminalId)"
                @click="retry(item.terminalId)"
              >
                重新安装
              </button>
            </template>
          </ResourceRow>
        </li>
      </ul>
      <p class="muted">
        操作就绪情况请在该终端的详情中核对。
      </p>
    </template>
    <CursorPagination
      v-if="failure !== 'denied' && (statusCursor || result?.nextCursor)"
      :has-first="Boolean(statusCursor)"
      :has-next="Boolean(result?.nextCursor)"
      :busy="busy || submitting"
      first-label="安装状态首页"
      next-label="下一页安装状态"
      @first="refresh(null)"
      @next="result?.nextCursor && refresh(result.nextCursor)"
    />
  </section>
</template>
