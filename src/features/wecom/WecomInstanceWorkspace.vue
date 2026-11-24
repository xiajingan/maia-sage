<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, ref, watch } from "vue";
import type { WecomApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import {
  corporationLabel,
  hasConfirmedWecomInstallation,
} from "./corporation-label";

const props = defineProps<{
  api: WecomApi;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  instanceId: string;
}>();
defineEmits<{ contacts: []; back: [] }>();
const page = shallowRef<GetChannelAppInstanceResponse>();
const loading = ref(false);
const message = ref("");
const forbidden = ref(false);
const lifetime = new globalThis.AbortController();
const bound = props.session.state.session;
const stop = watch(
  () => props.session.state.session,
  () => {
    lifetime.abort();
    page.value = undefined;
  },
  { flush: "sync" },
);
const syncLabels = {
  pending: "等待同步",
  running: "正在同步",
  completed: "同步已完成",
  partial: "部分完成",
  failed: "同步失败",
  interrupted: "同步已中断",
  unavailable: "同步暂不可用",
};

async function refresh() {
  if (loading.value || lifetime.signal.aborted) return;
  if (bound?.rootWorkspace.id !== props.workspaceId) {
    forbidden.value = true;
    message.value = "当前工作空间与接入入口不匹配。";
    return;
  }
  loading.value = true;
  page.value = undefined;
  message.value = "";
  const signal = lifetime.signal;
  try {
    const result = await props.session.withAccess(signal, (token) =>
      props.api.getChannelAppInstance(
        token,
        props.workspaceId,
        props.instanceId,
        signal,
      ),
    );
    if (
      result &&
      (result.workspaceId !== props.workspaceId ||
        result.instanceId !== props.instanceId)
    )
      throw new ApiFailure(404);
    if (!signal.aborted) page.value = result;
  } catch (error) {
    if (signal.aborted) return;
    forbidden.value =
      error instanceof ApiFailure && [403, 404].includes(error.status);
    message.value = forbidden.value
      ? "当前无权访问此企微实例。"
      : "暂时无法读取接入状态，请重试。";
  } finally {
    loading.value = false;
  }
}

onMounted(() => void refresh());
onBeforeUnmount(() => {
  lifetime.abort();
  stop();
});
</script>
<template>
  <header class="intro">
    <h1>企业微信接入详情</h1>
    <p v-if="page">
      {{ corporationLabel(page) }}
    </p>
  </header>
  <section
    class="panel"
    :aria-busy="loading"
    aria-labelledby="instance-status"
  >
    <div class="panel-heading terminal-heading">
      <h2 id="instance-status">
        接入状态
      </h2>
      <button @click="$emit('back')">
        查看本空间的企业
      </button>
    </div>
    <div class="notice">
      <p
        v-if="loading"
        role="status"
      >
        正在核对接入状态…
      </p>
      <div
        v-else-if="message"
        role="alert"
      >
        <p>{{ message }}</p>
        <button
          v-if="!forbidden"
          @click="refresh()"
        >
          重新读取
        </button>
      </div>
      <template v-else-if="page">
        <p>
          {{
            hasConfirmedWecomInstallation(page)
              ? "已接入"
              : page.status === "disabled"
                ? "已停止访问"
                : "授权范围待核对"
          }}
        </p>
        <p>通讯录 {{ syncLabels[page.sync] }}</p>
        <div>
          <button @click="$emit('contacts')">
            查看内部联系人
          </button>
        </div>
      </template>
    </div>
  </section>
</template>
