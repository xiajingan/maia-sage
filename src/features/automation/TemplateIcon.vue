<script setup lang="ts">
const paths = {
  info: "M4 4h16v16H4zM8 9h8M8 13h5M8 16h4",
  contact:
    "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  text: "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM8 9h9M8 13h6",
  input: "M3 5h18v14H3zM7 9v6M10 12h7",
  checkbox: "M3 3h18v18H3zM7 12l3 3 7-7",
  button: "M3 6h18v12H3zM9 12h6",
  flow: "M3 3h7v6H3zM14 15h7v6h-7zM6 9v6q0 3 3 3h5M14 6h6m-3-3 3 3-3 3",
  check: "M5 12l4 4L19 6",
  plus: "M4 12h16M12 4v16",
  arrow: "M9 6l6 6-6 6",
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template>
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    stroke-width="1.8"
  >
    <path :d="paths[name]" />
  </svg>
</template>
<style scoped>
svg {
  inline-size: 1.25em;
  block-size: 1.25em;
  flex: none;
}
</style>
