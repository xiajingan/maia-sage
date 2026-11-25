<script setup lang="ts">
withDefaults(defineProps<{
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
}>(), { tone: "neutral" });
</script>

<template>
  <span
    class="status-text"
    :data-tone="tone"
  >{{ label }}</span>
</template>
