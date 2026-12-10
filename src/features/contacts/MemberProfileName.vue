<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import { bindNames } from "./wecom-sdk";

const props = defineProps<{ grant?: GetWecomAccountProfileResponse["name"] }>();
const element = useTemplateRef<globalThis.HTMLElement>("name");
const active = ref(false);
watch(() => props.grant, async (grant, _, cleanup) => {
  active.value = false;
  if (!grant) return;
  const controller = new globalThis.AbortController();
  cleanup(() => controller.abort());
  await bindNames({ ...grant, environment: "member", pageKey: "account_profile", pageUrl: globalThis.location.href }, {
    signal: controller.signal,
    async mount() {
      active.value = true;
      await nextTick();
      return element.value ? [element.value] : [];
    },
    unmount() { if (!controller.signal.aborted) active.value = false; },
    onElementFailure() { if (!controller.signal.aborted) active.value = false; },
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
  <span v-else>姓名暂不可展示</span>
</template>
