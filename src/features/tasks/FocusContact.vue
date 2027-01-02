<script setup lang="ts">
defineProps<{id:string;label:string;execution:string;recipient:string;disabled:boolean}>();
defineEmits<{open:[]}>();
</script>
<template>
  <button
    type="button"
    class="mobile-target"
    data-anchor="open_chat"
    :data-component-id="id"
    :aria-label="'打开任务会话：' + recipient + '（执行 ' + execution + '）'"
    :disabled="disabled"
    @click="$emit('open')"
  >
    <strong>{{ recipient }}</strong><span>{{ label }} ›</span>
  </button>
</template>
