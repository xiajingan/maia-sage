<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from "vue";

defineProps<{ name: string; current: boolean }>();
const emit = defineEmits<{ confirm: []; close: [] }>();
const dialog = useTemplateRef("dialog");

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="terminal-unbind-title"
    @cancel.prevent="emit('close')"
  >
    <form
      class="notice"
      @submit.prevent="current && emit('confirm')"
    >
      <h2 id="terminal-unbind-title">
        解绑企微账号
      </h2>
      <p>将解除「{{ name }}」与当前企微账号的绑定。此账号会留在账号列表，重新绑定终端前无法执行任务。Celt 将继续接入。</p>
      <p
        v-if="!current"
        role="alert"
      >
        绑定或权限已变化，请返回终端列表核对。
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
          :disabled="!current"
        >
          确认解绑
        </button>
      </div>
    </form>
  </dialog>
</template>
