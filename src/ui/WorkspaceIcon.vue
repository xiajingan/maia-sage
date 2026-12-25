<script setup lang="ts">
const paths = {
  edit: "m15 5 4 4M4 20l4-1L21 6l-3-3L5 16Z",
  flow: "M3 3h6v6H3zM15 15h6v6h-6zM6 9v6a3 3 0 0 0 3 3h6",
  application:
    "M4 3h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7l-5 3v-3H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm4 8 3 3 5-6",
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  desktop: "M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-5 0h10",
  account: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a8 6 0 0 1 16 0v1",
  tasks: "M3 6l2 2 4-4m3 2h9M3 16l2 2 4-4m3 2h9",
  settings:
    "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  chevron: "M6 9l6 6 6-6",
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template>
  <svg
    aria-hidden="true"
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path :d="paths[name]" />
  </svg>
</template>
