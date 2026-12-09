<script setup lang="ts">
defineProps<{ label: string; maxLength?: number }>();
const search = defineModel<string>({ required: true });
</script>

<template>
  <input
    v-model="search"
    type="search"
    :aria-label="label"
    :placeholder="label"
    :maxlength="maxLength"
  >
</template>
