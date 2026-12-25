<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, useTemplateRef, watch } from "vue";

const props = defineProps<{ selected: string }>();
const viewport = useTemplateRef("viewport");
const sheet = useTemplateRef("sheet");
const overflow = ref(false);
const left = ref(false);
const right = ref(false);
let observer: globalThis.ResizeObserver | undefined;
let drag: { pointer: number; x: number; offset: number } | undefined;

function update() {
  const el = viewport.value!;
  overflow.value = el.scrollWidth > el.clientWidth + 1;
  left.value = el.scrollLeft > 1;
  right.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}
function center() {
  const el = viewport.value!;
  const selected = sheet.value?.querySelector(
    '[data-node][aria-pressed="true"]',
  );
  const box = selected?.getBoundingClientRect();
  el.scrollLeft = box
    ? el.scrollLeft +
      box.left +
      box.width / 2 -
      el.getBoundingClientRect().left -
      el.clientWidth / 2
    : (el.scrollWidth - el.clientWidth) / 2;
  update();
}
function move(direction: number) {
  const el = viewport.value!;
  el.scrollLeft += direction * Math.max(1, el.clientWidth * 0.75);
}
function start(event: globalThis.PointerEvent) {
  if (
    !overflow.value ||
    event.pointerType !== "mouse" ||
    event.button !== 0 ||
    (event.target as globalThis.Element).closest("button")
  )
    return;
  const el = viewport.value!;
  drag = { pointer: event.pointerId, x: event.clientX, offset: el.scrollLeft };
  el.setPointerCapture(event.pointerId);
}
function pan(event: globalThis.PointerEvent) {
  if (drag && drag.pointer === event.pointerId)
    viewport.value!.scrollLeft = drag.offset + drag.x - event.clientX;
}
watch(() => props.selected, center, { flush: "post" });
onMounted(() => {
  center();
  // Height changes while editing must not undo a manual horizontal pan.
  let width = viewport.value!.clientWidth;
  let contentWidth = sheet.value!.clientWidth;
  observer = new globalThis.ResizeObserver(() => {
    if (!viewport.value || !sheet.value) return;
    if (
      width === viewport.value.clientWidth &&
      contentWidth === sheet.value.clientWidth
    )
      return;
    width = viewport.value.clientWidth;
    contentWidth = sheet.value.clientWidth;
    center();
  });
  observer.observe(viewport.value!);
  observer.observe(sheet.value!);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div
    v-if="overflow"
    class="pan-bar"
  >
    <button
      type="button"
      aria-label="向左查看画布"
      :disabled="!left"
      @click="move(-1)"
    >
      ←
    </button>
    <button
      type="button"
      @click="center"
    >
      {{ selected ? "定位选中节点" : "回到主线" }}
    </button>
    <button
      type="button"
      aria-label="向右查看画布"
      :disabled="!right"
      @click="move(1)"
    >
      →
    </button>
  </div>
  <div
    ref="viewport"
    class="flow-viewport"
    :class="{ pannable: overflow }"
    role="region"
    aria-label="流程画布"
    :tabindex="overflow ? 0 : undefined"
    @scroll="update"
    @pointerdown="start"
    @pointermove="pan"
    @lostpointercapture="drag = undefined"
  >
    <div
      ref="sheet"
      class="flow-sheet"
    >
      <slot />
    </div>
  </div>
</template>
<style scoped>
.flow-viewport {
  min-inline-size: 0;
  border-radius: var(--radius-panel);
  background:
    radial-gradient(var(--flow-paper-point) var(--line-thin), transparent var(--line-thin))
      0 0 / var(--space-4) var(--space-4),
    var(--flow-paper);
  overflow-x: auto;
  overscroll-behavior-inline: contain;
}
.flow-viewport.pannable {
  cursor: grab;
  user-select: none;
}
.pannable :deep(button) {
  scroll-margin-block-start: var(--header-height);
}
.flow-viewport.pannable:active {
  cursor: grabbing;
}
.flow-sheet {
  inline-size: max-content;
  min-inline-size: 100%;
  padding: var(--space-5) var(--space-2);
}
.pan-bar {
  display: flex;
  justify-content: center;
  padding-block: var(--space-1);
  background: var(--color-surface);
  border-block-end: var(--line-thin) solid var(--color-line);
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  gap: var(--space-1);
}
.pan-bar button {
  min-inline-size: var(--touch-target);
  padding-inline: var(--space-2);
  font-size: var(--text-small);
}
</style>
