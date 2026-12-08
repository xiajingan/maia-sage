<script setup lang="ts">
import Button from "primevue/button";

withDefaults(defineProps<{
  hasFirst: boolean;
  hasNext: boolean;
  busy: boolean;
  firstLabel?: string;
  nextLabel?: string;
}>(), { firstLabel: "返回第一页", nextLabel: "下一页" });
defineEmits<{ first: []; next: [] }>();
</script>

<template>
  <nav
    v-if="hasFirst || hasNext"
    class="actions pagination"
    aria-label="列表分页"
  >
    <Button
      v-if="hasFirst"
      :label="firstLabel"
      severity="secondary"
      text
      :disabled="busy"
      @click="$emit('first')"
    />
    <Button
      v-if="hasNext"
      :label="nextLabel"
      severity="secondary"
      outlined
      :disabled="busy"
      @click="$emit('next')"
    />
  </nav>
</template>
