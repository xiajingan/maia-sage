<script setup lang="ts">
defineProps<{ identity: string; status: string; metadata?: string }>();
</script>

<template>
  <div
    class="resource-columns"
    aria-hidden="true"
  >
    <span>{{ identity }}</span>
    <span>{{ status }}</span>
    <span v-if="metadata">{{ metadata }}</span>
    <span>操作</span>
  </div>
</template>
