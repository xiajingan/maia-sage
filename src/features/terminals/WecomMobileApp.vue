<script setup lang="ts">
import { workbenchViewId } from "../../api/workbench-view";
import { defineAsyncComponent, onBeforeUnmount, onMounted, shallowRef, ref } from "vue";
import type { TaskExecutionApi, WecomAccountApi } from "../../api/mud";
import { taskExecutionPath, legacyTaskExecutionPath, wecomAccountPath, readWecomAccountEntry } from "./wecom-binding-route";

type Session = Awaited<ReturnType<WecomAccountApi["completeWecomAccountAuthorization"]>>;
const WecomAccountPage = defineAsyncComponent(() => import("./WecomAccountPage.vue"));
type Page = typeof wecomAccountPath | typeof taskExecutionPath | typeof legacyTaskExecutionPath;
defineProps<{ api?: WecomAccountApi & TaskExecutionApi }>();
// An opaque document instance distinguishes a reload from the same cached view.
const viewId = workbenchViewId();
const initial = readWecomAccountEntry(globalThis.location.search);
const entry = shallowRef(initial);
const session = shallowRef<Session>();
function currentPage(): Page {
  const path = globalThis.location.pathname;
  return path === taskExecutionPath || path === legacyTaskExecutionPath ? path : wecomAccountPath;
}
const page = currentPage();
if (globalThis.location.search || globalThis.location.hash)
  globalThis.history.replaceState(null, "", globalThis.location.pathname);

function remember(result: Session) {
  session.value = { context: result.context, account: result.account };
  entry.value = { kind: "entry" };
}
// A cached document retains the OAuth context, never the old controls or
// pending requests. Remount the visible page to rebuild its own observers.
const generation = ref(0);
function restore(event: globalThis.PageTransitionEvent) {
  if (!event.persisted) return;
  entry.value = { kind: "entry" };
  generation.value++;
}
onMounted(() => {
  globalThis.addEventListener("pageshow", restore);
});
onBeforeUnmount(() => {
  globalThis.removeEventListener("pageshow", restore);
});
</script>

<template>
  <div
    role="group"
    :aria-label="'应用视图 ' + viewId"
  >
    <WecomAccountPage
      :key="generation"
      :path="page"
      :api="api"
      :entry="entry"
      :session="session"
      @authenticated="remember"
      @session-lost="session = undefined"
    />
  </div>
</template>
