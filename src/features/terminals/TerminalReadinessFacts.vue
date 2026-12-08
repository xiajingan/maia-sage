<script setup lang="ts">
import { computed } from "vue";
import type { ListTerminalsResponse } from "maia-mud-client";
import StatusText from "../../ui/StatusText.vue";
import { terminalRuntimeStatus } from "./terminal-list-status";

type Terminal = ListTerminalsResponse["items"][number];
const props = defineProps<{ terminal: Terminal; current: boolean }>();
const readiness = computed(() => props.terminal.readiness);
const registration = computed(() => props.terminal.access?.state ?? readiness.value?.registration);
const runtime = computed(() => readiness.value?.runtime);
const config = computed(() => readiness.value?.configuration);
const runtimeStatus = computed(() => terminalRuntimeStatus(props.terminal, props.current));
const configurationStatus = computed(() => {
  if (!config.value || config.value.state === "unreported") return "未上报";
  if (!props.current || registration.value === "revoked")
    return "配置状态待确认";
  return { pending: "待应用", applied: "已应用", unknown: "配置状态待确认" }[
    config.value.state
  ];
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const date = (value: string) => dateFormat.format(new Date(value));
</script>
<template>
  <div>
    <dt>运行检查</dt>
    <dd>
      <StatusText v-bind="runtimeStatus" />
      <p
        v-if="runtime?.observedAt"
        class="muted"
      >
        {{ runtimeStatus.label === "运行情况待确认" ? "上次检查" : "检查时间" }}
        <time :datetime="runtime.observedAt">{{
          date(runtime.observedAt)
        }}</time>
      </p>
    </dd>
  </div>
  <div>
    <dt>配置状态</dt>
    <dd>
      {{ configurationStatus }}
      <p
        v-if="config?.expected"
        class="muted"
      >
        期望第 {{ config.expected.version }} 版，发布于
        <time :datetime="config.expected.publishedAt">{{
          date(config.expected.publishedAt)
        }}</time>
      </p>
      <p
        v-if="config?.applied"
        class="muted"
      >
        最近应用第 {{ config.applied.version }} 版，应用于
        <time :datetime="config.applied.appliedAt">{{
          date(config.applied.appliedAt)
        }}</time>
      </p>
    </dd>
  </div>
</template>
