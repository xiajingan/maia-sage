<script setup lang="ts">
import Button from "primevue/button";
import { onBeforeUnmount, onMounted, shallowRef, ref, watch } from "vue";
import type { WecomApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { corporationLabel } from "./corporation-label";
import { installationStatus, syncLabels } from "./wecom-status";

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
  <PageHeader
    title="企业微信接入详情"
    focus-title
  >
    <template #breadcrumb>
      <Button
        label="返回企业微信接入"
        text
        @click="$emit('back')"
      />
    </template>
    <template #actions>
      <Button
        v-if="page"
        label="查看内部联系人"
        @click="$emit('contacts')"
      />
      <Button
        v-else-if="message && !forbidden"
        label="重新读取"
        severity="secondary"
        outlined
        @click="refresh()"
      />
    </template>
  </PageHeader>
  <section
    class="panel"
    :aria-busy="loading"
    aria-label="接入状态"
  >
    <div class="notice">
      <div
        v-if="loading"
        role="status"
      >
        <StatusText
          label="正在核对接入状态…"
          tone="info"
        />
      </div>
      <div
        v-else-if="message"
        role="alert"
      >
        <StatusText
          :label="message"
          :tone="forbidden ? 'warning' : 'danger'"
        />
      </div>
      <template v-else-if="page">
        <div class="terminal-title instance-title">
          <h2>{{ corporationLabel(page) }}</h2>
          <StatusText v-bind="installationStatus(page)" />
        </div>
        <dl class="terminal-facts">
          <div>
            <dt>通讯录</dt>
            <dd>{{ syncLabels[page.sync] }}</dd>
          </div>
          <div>
            <dt>授权范围</dt>
            <dd>
              {{
                page.scope.completeness === "verified"
                  ? "当前范围已核实"
                  : "范围待核对"
              }}
            </dd>
          </div>
        </dl>
      </template>
    </div>
  </section>
</template>

<style scoped>
.instance-title h2 {
  overflow-wrap: anywhere;
}
</style>
