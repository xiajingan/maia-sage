<script setup lang="ts">
import Button from "primevue/button";
import { onBeforeUnmount, onMounted, shallowRef, ref, watch } from "vue";
import type { PluginApi, WecomApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { corporationLabel, hasConfirmedWecomInstallation } from "./corporation-label";
import WecomOperations from "../plugins/WecomOperations.vue";
import WecomInstallationFacts from "./WecomInstallationFacts.vue";
import { installationStatus } from "./wecom-status";

const props = defineProps<{
  api: WecomApi & Partial<Pick<PluginApi, "listWecomPluginOperations">>;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  returnOperationId?: string;
  instanceId: string;
}>();
const emit = defineEmits<{
  contacts: [];
  back: [];
  terminals: [event: globalThis.MouseEvent];
  pluginSource: [event: globalThis.MouseEvent, path: string, itemId: string];
}>();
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
  message.value = "";
  forbidden.value = false;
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
    if (forbidden.value) page.value = undefined;
    message.value = forbidden.value
      ? "当前无权访问此企微实例。"
      : page.value ? "刷新未完成，当前显示上次读取的接入状态。" : "暂时无法读取接入状态，请重试。";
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
    :title="page ? corporationLabel(page) : `企业微信实例 ${instanceId}`"
    :focus-title="!returnOperationId"
  >
    <template #breadcrumb>
      <Button
        label="返回工作环境"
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
        v-if="!forbidden"
        :label="message ? '重新读取' : '刷新接入状态'"
        :disabled="loading"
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
      <template v-if="page">
        <div
          class="result-summary"
          :class="{ attention: installationStatus(page).tone === 'warning' }"
        >
          <StatusText v-bind="installationStatus(page)" />
        </div>
        <WecomInstallationFacts
          :instance="page"
          @terminals="$emit('terminals', $event)"
        />
      </template>
    </div>
  </section>
  <WecomOperations
    v-if="page && hasConfirmedWecomInstallation(page) && !loading && !message && api.listWecomPluginOperations"
    :key="page.instanceId + ':' + page.authorizationVersion + ':' + page.scopeVersion"
    :list="api.listWecomPluginOperations"
    :session="session"
    :workspace-id="workspaceId"
    :instance-id="instanceId"
    :return-operation-id="returnOperationId"
    @source="(event, path, itemId) => emit('pluginSource', event, path, itemId)"
  />
</template>
