<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, shallowRef, ref, useTemplateRef } from "vue";
import type { GetTerminalBindingNameConfigResponse } from "maia-mud-client";
import type { NameApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { bindNames } from "../contacts/wecom-sdk";

const props = defineProps<{
  getConfig: NameApi["getTerminalBindingNameConfig"];
  controller: ReturnType<typeof createSessionController>;
  terminalId: string;
  operationId: string;
  instanceId: string;
  corporationId: string;
}>();
const config = shallowRef<GetTerminalBindingNameConfigResponse>();
const element = useTemplateRef("name");
const busy = ref(false);
let attempt: globalThis.AbortController | undefined;

async function load() {
  if (busy.value || config.value) return;
  attempt?.abort();
  const current = new globalThis.AbortController();
  attempt = current;
  const { signal } = current;
  busy.value = true;
  try {
    const result = await props.controller.withAccess(signal, (token) =>
      props.getConfig(token, props.terminalId, props.operationId, signal),
    );
    if (
      signal.aborted || !result || result.instanceId !== props.instanceId ||
      result.corpId !== props.corporationId || result.references.length !== 1
    ) return;
    await bindNames(result, {
      signal,
      mount: async () => {
        if (signal.aborted) return [];
        config.value = result;
        await nextTick();
        return signal.aborted || !element.value ? [] : [element.value];
      },
      unmount: () => {
        if (attempt === current) config.value = undefined;
      },
    });
  } catch {
    if (!signal.aborted) config.value = undefined;
  } finally {
    if (!signal.aborted) busy.value = false;
  }
}
onMounted(() => void load());
onBeforeUnmount(() => attempt?.abort());
</script>

<template>
  <ww-open-data
    v-if="config"
    ref="name"
    type="userName"
    :openid="config.references[0]!.userId"
    :corpid="config.corpId"
  />
  <template v-else>
    <span class="muted">{{ busy ? "正在获取姓名…" : "姓名暂不可用" }}</span>
    <button
      v-if="!busy"
      class="action-link"
      type="button"
      @click="load"
    >
      重试姓名
    </button>
  </template>
</template>
