<script setup lang="ts">
import { workbenchViewId } from "../../api/workbench-view";
import { defineAsyncComponent, onBeforeUnmount, onMounted, shallowRef, ref } from "vue";
import type { TaskExecutionApi, WecomAccountApi } from "../../api/mud";
import { taskExecutionPath, legacyTaskExecutionPath, wecomAccountPath, readWecomAccountEntry } from "./wecom-binding-route";

type Session = Awaited<ReturnType<WecomAccountApi["completeWecomAccountAuthorization"]>>;
const TaskExecutionPage = defineAsyncComponent(() => import("../tasks/TaskExecutionPage.vue"));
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
const page = ref(currentPage());
if (globalThis.location.search || globalThis.location.hash)
  globalThis.history.replaceState(null, "", globalThis.location.pathname);

function remember(result: Session) {
  session.value = { context: result.context, account: result.account };
  entry.value = { kind: "entry" };
}
function navigate(path: Page) {
  if (path === page.value) return;
  // Never replay a task OAuth callback on the account page, even if the
  // user leaves before the task page has finished authorizing.
  entry.value = { kind: "entry" };
  globalThis.history.pushState(null, "", path);
  page.value = path;
}
function pop() { page.value = currentPage(); }
// A cached document retains the OAuth context, never the old controls or
// pending requests. Remount the visible page to rebuild its own observers.
const generation = ref(0);
function restore(event: globalThis.PageTransitionEvent) {
  if (!event.persisted) return;
  entry.value = { kind: "entry" };
  pop();
  generation.value++;
}
onMounted(() => {
  globalThis.addEventListener("popstate", pop);
  globalThis.addEventListener("pageshow", restore);
});
onBeforeUnmount(() => {
  globalThis.removeEventListener("popstate", pop);
  globalThis.removeEventListener("pageshow", restore);
});
</script>

<template>
  <div
    role="group"
    :aria-label="'应用视图 ' + viewId"
  >
    <WecomAccountPage
      v-if="page === wecomAccountPath"
      :key="generation"
      :api="api"
      :entry="entry"
      :session="session"
      @authenticated="remember"
      @session-lost="session = undefined"
      @task="navigate(taskExecutionPath)"
    />
    <TaskExecutionPage
      v-else
      :key="page + generation"
      :api="api"
      :entry="entry"
      :session="session"
      :task-path="page"
      @authenticated="remember"
      @session-lost="session = undefined"
      @account="navigate(wecomAccountPath)"
    />
  </div>
</template>
