<script setup lang="ts">
defineProps<{ ordered?: boolean; compact?: boolean; inline?: boolean; spaced?: boolean }>();
</script>

<template>
  <component
    :is="ordered ? 'ol' : 'ul'"
    class="record-list"
    :class="{ 'compact-records': compact, 'inline-records': inline, 'spaced-records': spaced }"
    role="list"
  >
    <slot />
  </component>
</template>
