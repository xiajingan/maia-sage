<script setup lang="ts">
defineProps<{ label: string; searchLabel?: string; maxLength?: number; count?: string }>();
const search = defineModel<string>({ default: "" });
</script>

<template>
  <div
    class="list-toolbar"
    role="group"
    :aria-label="label"
  >
    <input
      v-if="searchLabel"
      v-model="search"
      type="search"
      :aria-label="searchLabel"
      :placeholder="searchLabel"
      :maxlength="maxLength"
    >
    <slot />
    <span
      v-if="count"
      class="list-count"
      role="status"
    >{{ count }}</span>
    <slot name="actions" />
  </div>
</template>
