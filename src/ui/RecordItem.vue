<script setup lang="ts">
defineProps<{ selected?: boolean }>();
</script>

<template>
  <li
    class="record-item"
    :data-selected="selected || undefined"
  >
    <slot />
  </li>
</template>
