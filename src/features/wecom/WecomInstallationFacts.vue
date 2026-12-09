<script setup lang="ts">
import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import StatusText from "../../ui/StatusText.vue";
import { syncLabels } from "./wecom-status";

defineProps<{
  instance: Pick<GetChannelAppInstanceResponse, "corporationName" | "currentUserWecomBound" | "scope" | "sync" | "archive" | "terminal" | "status">;
  showCorporation?: boolean;
}>();

defineEmits<{ terminals: [event: globalThis.MouseEvent] }>();
const scopeBasis = {
  member_self: "成员本人授权",
  administrator_explicit: "管理员指定范围",
  pending_verification: "范围待核对",
} satisfies Record<GetChannelAppInstanceResponse["scope"]["basis"], string>;
const archiveLabel = { not_enabled: "未开通" } satisfies Record<GetChannelAppInstanceResponse["archive"], string>;
const terminalLabel = { not_configured: "本次接入未配置终端" } satisfies Record<GetChannelAppInstanceResponse["terminal"], string>;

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
      <dd>{{ instance.scope.completeness === "verified" ? scopeBasis[instance.scope.basis] : "范围待核对" }}</dd>
    </div>
    <div>
      <dt>业务接入</dt>
      <dd>Mint、Tea 共用此实例</dd>
    </div>
    <div>
      <dt>Tea 会话存档</dt>
      <dd>{{ archiveLabel[instance.archive] }}</dd>
    </div>
    <div>
      <dt>终端接入</dt>
      <dd>
        <span>{{ terminalLabel[instance.terminal] }}</span>
        <a
          v-if="instance.status === 'active'"
          href="/terminals"
          class="terminal-next-step"
          @click="$emit('terminals', $event)"
        >接入终端并登记企微账号</a>
      </dd>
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
.terminal-next-step { display: block; color: var(--color-action); text-underline-offset: .2em; }
.installation-facts time { font-variant-numeric: tabular-nums; }
</style>
