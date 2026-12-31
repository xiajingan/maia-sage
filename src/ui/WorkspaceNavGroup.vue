<script setup lang="ts">
import { ref, watch } from "vue";
import WorkspaceIcon from "./WorkspaceIcon.vue";

const props = defineProps<{
  id: string;
  label: string;
  icon: "settings" | "flow";
  href: string;
  current: boolean;
  path: string;
}>();
const emit = defineEmits<{ follow: [event: globalThis.MouseEvent] }>();
const expanded = ref(true);
watch(() => props.path, () => {
  if (props.current) expanded.value = true;
});
</script>

<template>
  <li class="workspace-group">
    <div class="workspace-group-heading">
      <a
        :href="href"
        :aria-current="current ? 'location' : undefined"
        @click="expanded = true; emit('follow', $event)"
      >
        <WorkspaceIcon :name="icon" />{{ label }}
      </a>
      <button
        type="button"
        :aria-controls="id"
        :aria-expanded="expanded"
        :aria-label="(expanded ? '收起' : '展开') + label"
        @click="expanded = !expanded"
      >
        <WorkspaceIcon name="chevron" />
      </button>
    </div>
    <ul
      v-show="expanded"
      :id="id"
    >
      <slot />
    </ul>
  </li>
</template>
