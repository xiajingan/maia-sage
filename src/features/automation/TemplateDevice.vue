<script setup lang="ts">
import "../../styles/wecom-mobile.css";
import { computed } from "vue";
const props = defineProps<{ name: string; host: string }>();
const binding = computed(
  () => props.host === "首次绑定" || props.host === "重新核验",
);
</script>
<template>
  <div class="phone">
    <div
      class="system"
      aria-hidden="true"
    >
      <b>9:41</b>
      <svg
        viewBox="0 0 60 14"
        fill="currentColor"
      >
        <path d="M0 9h3v4H0zm5-3h3v7H5zm5-3h3v10h-3zm5-3h3v13h-3z" />
        <path
          d="M22 5q8-7 16 0m-13 3q5-5 10 0m-7 3q2-2 4 0"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        />
        <rect
          x="42"
          y="2"
          width="16"
          height="10"
          rx="2"
          fill="none"
          stroke="currentColor"
        />
        <rect
          x="44"
          y="4"
          width="12"
          height="6"
          rx="1"
        />
      </svg>
    </div>
    <div class="host">
      <span aria-hidden="true">‹</span><strong>{{ host === "完整页面" ? "当前执行" : host }}</strong><span aria-hidden="true">•••</span>
    </div>
    <div
      class="screen"
      :class="{ binding }"
    >
      <div
        class="mobile-card"
        :class="binding ? 'mobile-binding' : 'mobile-task'"
      >
        <div
          v-if="!binding"
          class="mobile-between"
        >
          <strong>{{ name || "未命名模板" }}</strong><span class="mobile-stage">{{
            host === "工作台"
              ? "准备执行"
              : host === "聊天侧栏"
                ? "执行中"
                : "布局预览"
          }}</span>
        </div>
        <p
          v-if="!binding"
          class="mobile-label"
        >
          执行账号 · 陈晨
        </p>
        <slot />
      </div>
    </div>
  </div>
</template>
<style scoped>
.phone {
  display: flex;
  flex-direction: column;
  inline-size: min(100%, calc(var(--reading-width) / 2), max(16rem, 36dvh));
  aspect-ratio: 390 / 844;
  align-self: start;
  min-inline-size: 0;
  min-block-size: 0;
  border: var(--space-2) solid var(--color-ink);
  border-radius: var(--radius-pill);
  background: var(--color-workspace-chrome);
  box-shadow:
    0 var(--space-3) var(--space-5)
      color-mix(in srgb, var(--color-ink) 15%, transparent),
    0 0 0 var(--focus-offset) var(--color-muted);
  overflow: hidden;
  color: var(--color-ink);
  text-align: start;
}
.system,
.host {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--color-surface);
}
.system {
  padding: var(--space-2) var(--space-5) var(--space-1);
  font-size: var(--text-small);
  position: relative;
}
.system::before {
  content: "";
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  background: var(--color-ink);
  width: 25%;
  height: var(--space-4);
  border-radius: var(--radius-pill);
}
.system svg {
  inline-size: var(--header-height);
}
.host {
  padding: var(--space-1) var(--space-4) var(--space-2);
  border-block-end: var(--line-thin) solid var(--color-line);
}
.host span {
  inline-size: var(--space-5);
}
.host span:first-child {
  font-size: var(--text-title);
  line-height: 1;
}
.screen {
  flex: 1;
  min-block-size: 0;
  overflow-y: auto;
  overflow-wrap: anywhere;
  padding: var(--space-3);
  font-size: var(--text-body);
}
.screen .mobile-card {
  margin: 0;
  padding: var(--space-3);
}
.screen.binding,
.screen.binding .mobile-card {
  padding: var(--space-4);
}
.screen p {
  margin: var(--space-1) 0 var(--space-2);
}
.phone::after {
  content: "";
  display: block;
  background: var(--color-ink);
  inline-size: 32%;
  block-size: var(--line-accent);
  border-radius: var(--radius-pill);
  margin: var(--space-2) auto;
}
</style>
