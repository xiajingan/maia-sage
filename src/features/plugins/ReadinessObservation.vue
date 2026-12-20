<script setup lang="ts">
import type { ReadinessPage } from "./action-readiness";
defineProps<{
  snapshot?: ReadinessPage["snapshot"];
  failure: string | undefined;
  expired: boolean;
}>();
const time = (value: string) =>
  new Date(value).toLocaleString("zh-CN", { hour12: false });
</script>
<template>
  <small
    v-if="expired"
    role="status"
  >核对结果已过期，请重新核对。</small>
  <small
    v-else-if="failure"
    role="status"
  >暂时无法核对，请刷新插件后重试。</small>
  <small
    v-else-if="snapshot"
    class="observation"
    role="status"
  >
    <span>
      核对时间
      <time :datetime="snapshot.checkedAt">{{ time(snapshot.checkedAt) }}</time>
      <template v-if="snapshot.observedAt">
        · 最早观测
        <time :datetime="snapshot.observedAt">{{
          time(snapshot.observedAt)
        }}</time></template>
    </span>
    <template
      v-if="snapshot.mainWindow + snapshot.loginWindow + snapshot.unconfirmed"
    >
      <span>检测到企微主窗口 {{ snapshot.mainWindow }} 台 · 登录窗口
        {{ snapshot.loginWindow }} 台 · 待确认
        {{ snapshot.unconfirmed }} 台<template
          v-if="snapshot.conflict || snapshot.missing"
        >（其中读数冲突 {{ snapshot.conflict }} 台，缺少读数
          {{ snapshot.missing }} 台）</template></span>
      <span>已核验绑定账号
        {{ snapshot.verified }} 台。仅检测到主窗口无法确认账号身份。</span>
    </template>
  </small>
</template>
<style scoped>
.observation {
  display: grid;
  gap: var(--space-1);
  color: var(--color-muted);
}
</style>
