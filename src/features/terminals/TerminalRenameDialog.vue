<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import type { RenameTerminalResponse } from "maia-mud-client";
import { ApiFailure } from "../../auth/session";

const props = defineProps<{
  terminalId: string;
  currentName: string;
  current: boolean;
  save: (displayName: string, signal: globalThis.AbortSignal) => Promise<RenameTerminalResponse | undefined>;
}>();
const emit = defineEmits<{
  close: [];
  saved: [name: string];
  check: [];
}>();
const dialog = useTemplateRef("dialog");
const input = useTemplateRef("input");
const draft = ref(props.currentName);
const busy = ref(false);
const failure = ref<string>();
const lifetime = new globalThis.AbortController();
const name = computed(() => draft.value.trim());
const valid = computed(() => {
  const length = Array.from(name.value).length;
  return length > 0 && length <= 64 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(draft.value);
});

async function submit() {
  if (busy.value || !valid.value || !props.current) return;
  const displayName = name.value;
  busy.value = true;
  failure.value = undefined;
  try {
    const updated = await props.save(displayName, lifetime.signal);
    if (lifetime.signal.aborted) return;
    if (!updated || updated.terminalId !== props.terminalId || updated.displayName !== displayName)
      throw new ApiFailure(0);
    emit("saved", updated.displayName);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [403, 404, 409].includes(error.status)) {
      failure.value = "终端权限或接入状态已变化，请核对终端状态。";
    } else if (error instanceof ApiFailure && error.status === 400) {
      failure.value = "名称不符合要求，请调整后再保存。";
    } else {
      failure.value = "暂时无法确认是否保存成功，请核对列表中的名称。";
    }
    emit("check");
  } finally {
    busy.value = false;
  }
}
function close() {
  if (!busy.value) emit("close");
}
onMounted(() => {
  dialog.value?.showModal();
  input.value?.focus();
  input.value?.select();
});
onBeforeUnmount(() => {
  lifetime.abort();
  dialog.value?.close();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="terminal-rename-title"
    @cancel.prevent="close"
  >
    <form
      class="notice"
      :aria-busy="busy"
      @submit.prevent="submit"
    >
      <h2 id="terminal-rename-title">
        重命名终端
      </h2>
      <label for="terminal-display-name">终端名称</label>
      <input
        id="terminal-display-name"
        ref="input"
        v-model="draft"
        class="terminal-display-name"
        :disabled="busy || !current"
        aria-describedby="terminal-display-name-help"
        required
      >
      <p
        id="terminal-display-name-help"
        class="muted"
      >
        输入 1 至 64 个字符。
      </p>
      <p
        v-if="failure || !current"
        role="alert"
      >
        {{ failure ?? "当前终端已不可重命名。" }}
      </p>
      <div class="terminal-actions">
        <button
          type="button"
          :disabled="busy"
          @click="close"
        >
          取消
        </button>
        <button
          type="submit"
          class="primary"
          :disabled="busy || !valid || !current"
        >
          {{ busy ? "正在保存…" : "保存名称" }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.terminal-display-name {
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
