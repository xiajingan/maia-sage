<script setup lang="ts">
defineProps<{ focusInput?: boolean }>();
</script>
<template>
  <h2
    tabindex="-1"
    :autofocus="!focusInput"
  >
    <slot />
  </h2>
</template>
<style scoped>
/* The title announces the dialog. Keyboard focus rings remain on every control. */
h2:focus {
  outline: none;
}
</style>
