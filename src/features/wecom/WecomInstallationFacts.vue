<script setup lang="ts">
import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import StatusText from "../../ui/StatusText.vue";
import { syncLabels } from "./wecom-status";

defineProps<{
  instance: Pick<GetChannelAppInstanceResponse, "corporationName" | "currentUserWecomBound" | "scope" | "sync">;
  showCorporation?: boolean;
}>();

const syncTones = {
  pending: "info", running: "info", completed: "success", partial: "warning",
  failed: "danger", interrupted: "warning", unavailable: "neutral",
} as const;
</script>

<template>
  <dl class="installation-facts">
    <div v-if="showCorporation">
      <dt>企业</dt>
      <dd>{{ instance.corporationName ?? "企业名称暂不可用" }}</dd>
    </div>
    <div v-if="instance.currentUserWecomBound !== undefined">
      <dt>我的企微身份</dt>
      <dd>{{ instance.currentUserWecomBound ? "已绑定" : "未确认绑定" }}</dd>
    </div>
    <div>
      <dt>通讯录</dt>
      <dd>
        <StatusText
          :label="syncLabels[instance.sync]"
          :tone="syncTones[instance.sync]"
        />
      </dd>
    </div>
    <div>
      <dt>授权范围</dt>
      <dd>{{ instance.scope.completeness === "verified" ? "当前范围已核实" : "范围待核对" }}</dd>
    </div>
    <div>
      <dt>最近可信时间</dt>
      <dd>
        <time
          v-if="instance.scope.lastTrustedAt != null"
          :datetime="new Date(instance.scope.lastTrustedAt).toISOString()"
        >
          {{ new Date(instance.scope.lastTrustedAt).toLocaleString("zh-CN") }}
        </time>
        <template v-else>
          尚未建立可信记录
        </template>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.installation-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: var(--space-4) var(--space-5);
  margin: 0;
}
.installation-facts > div { min-inline-size: 0; overflow-wrap: anywhere; }
.installation-facts dt { color: var(--color-muted); font-size: var(--text-small); }
.installation-facts dd { margin: var(--space-1) 0 0; }
.installation-facts time { font-variant-numeric: tabular-nums; }
</style>
