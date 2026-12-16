<script setup lang="ts">
import { onMounted, ref } from "vue";

const props = defineProps<{
  title: string;
  description?: string;
  focusTitle?: boolean;
  titleId?: string;
  compact?: boolean;
}>();
const titleElement = ref<globalThis.HTMLHeadingElement>();
onMounted(() => {
  if (props.focusTitle) titleElement.value?.focus();
});
</script>

<template>
  <header
    class="page-header"
    :class="{ 'compact-header': compact }"
  >
    <div
      v-if="$slots.breadcrumb"
      class="page-breadcrumb"
    >
      <slot name="breadcrumb" />
    </div>
    <div class="page-header-row">
      <div class="page-heading">
        <h1
          :id="titleId"
          ref="titleElement"
          :class="{ 'accessible-heading': $slots.title }"
          :tabindex="focusTitle ? -1 : undefined"
        >
          {{ title }}
        </h1>
        <slot name="title" />
        <p
          v-if="description"
          class="page-description"
        >
          {{ description }}
        </p>
      </div>
      <div
        v-if="$slots.actions"
        class="page-actions"
      >
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
