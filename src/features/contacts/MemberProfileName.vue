<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import { bindNames, type NameRenderStatus } from "./wecom-sdk";

const props = defineProps<{ grant?: GetWecomAccountProfileResponse["name"] }>();
const element = useTemplateRef<globalThis.HTMLElement>("name");
const active = ref(false);
const issue = ref("");
function handleStatus(status: NameRenderStatus) {
  if (status.stage === "expired") issue.value = "姓名授权已到期";
  else if (status.failedAt === "load") issue.value = "企微姓名组件加载失败";
  else if (status.failedAt === "config") issue.value = "企微 JSSDK 企业配置核验失败";
  else if (status.failedAt === "agentConfig") issue.value = "企微 JSSDK 应用配置核验失败";
  else if (status.failedAt === "checkSession" || status.stage === "browser_session_unavailable")
    issue.value = "企微姓名组件会话核验失败";
  else if (status.failedAt === "bind") issue.value = "企微姓名组件渲染失败";
  else if (status.stage === "reload_required" || status.stage === "invalid")
    issue.value = "请重新打开工作台核验姓名";
}
watch(() => props.grant, async (grant, _, cleanup) => {
  active.value = false;
  issue.value = grant === null ? "未取得姓名展示授权" : "";
  if (!grant) return;
  const controller = new globalThis.AbortController();
  cleanup(() => controller.abort());
  await bindNames({ ...grant, environment: "member", pageKey: "account_profile", pageUrl: globalThis.location.href }, {
    signal: controller.signal,
    onStatus: handleStatus,
    async mount() {
      active.value = true;
      await nextTick();
      return element.value ? [element.value] : [];
    },
    unmount() { if (!controller.signal.aborted) active.value = false; },
    onElementFailure() {
      if (!controller.signal.aborted) {
        issue.value = "企微姓名组件渲染失败";
        active.value = false;
      }
    },
  });
}, { immediate: true });
</script>

<template>
  <ww-open-data
    v-if="active && grant"
    ref="name"
    :type="grant.type"
    :openid="grant.userId"
    :corpid="grant.corpId"
  />
  <span v-else>{{ issue || "正在核对姓名…" }}</span>
</template>
