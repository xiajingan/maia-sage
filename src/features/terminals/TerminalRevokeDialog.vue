<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import type { ChangeTerminalAccessData } from "maia-mud-client";
import { TerminalAccessChangeSchema } from "maia-mud-client/schemas";
import { Check } from "typebox/value";

type RevokeInput = Extract<ChangeTerminalAccessData["body"], { action: "revoke" }>;
const props = defineProps<{
  target: { terminalId: string; hostname: string; version: number };
  current: boolean;
}>();
const emit = defineEmits<{ confirm: [input: RevokeInput]; close: [] }>();
const dialog = useTemplateRef("dialog");
const reason = ref("");
const input = computed<RevokeInput>(() => ({
  action: "revoke",
  expectedVersion: props.target.version,
  confirmed: true,
  reason: reason.value.trim(),
}));
const valid = computed(() => Check(TerminalAccessChangeSchema, input.value));

function confirm() {
  if (valid.value && props.current) emit("confirm", input.value);
}

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="terminal-revoke-title"
    @cancel.prevent="emit('close')"
  >
    <form
      class="notice"
      @submit.prevent="confirm"
    >
      <h2 id="terminal-revoke-title">
        解除终端接入
      </h2>
      <p>终端：{{ target.hostname }}（ID {{ target.terminalId }}）</p>
      <p>解除后此终端的客户端将失效，已绑定的账号会解绑。再次接入时，请从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe。</p>
      <label for="terminal-revoke-reason">解除原因</label>
      <input
        id="terminal-revoke-reason"
        v-model="reason"
        class="revoke-reason"
        required
      >
      <p
        v-if="reason.trim() && !valid"
        role="alert"
      >
        请输入 1 至 256 个字符的解除原因。
      </p>
      <p
        v-if="!current"
        role="alert"
      >
        终端状态或权限已变更，请关闭后查看当前状态。
      </p>
      <div class="terminal-actions">
        <button
          type="button"
          autofocus
          @click="emit('close')"
        >
          取消
        </button>
        <button
          type="submit"
          class="terminal-danger-action"
          :disabled="!valid || !current"
        >
          确认解除接入
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.revoke-reason {
  min-height: var(--control-height);
  min-inline-size: 0;
  max-inline-size: 100%;
  padding: var(--space-2) var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  color: inherit;
  font: inherit;
}
</style>
