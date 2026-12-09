<script setup lang="ts">
import ListSearch from "./ListSearch.vue";

defineProps<{ label: string; searchLabel?: string; maxLength?: number; count?: string }>();
const search = defineModel<string>({ default: "" });
</script>

<template>
  <div
    class="list-toolbar"
    role="group"
    :aria-label="label"
  >
    <ListSearch
      v-if="searchLabel"
      v-model="search"
      :label="searchLabel"
      :max-length="maxLength"
    />
    <slot />
    <span
      v-if="count"
      class="list-count"
      role="status"
    >{{ count }}</span>
    <slot name="actions" />
  </div>
</template>
