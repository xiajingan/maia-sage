<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, ref } from "vue";
import type { TaskExecutionApi, WecomAccountApi } from "../../api/mud";
import TaskExecutionPage from "../tasks/TaskExecutionPage.vue";
import WecomAccountPage from "./WecomAccountPage.vue";
import { taskExecutionPath, legacyTaskExecutionPath, wecomAccountPath, readWecomAccountEntry } from "./wecom-binding-route";

type Session = Awaited<ReturnType<WecomAccountApi["completeWecomAccountAuthorization"]>>;
type Page = typeof wecomAccountPath | typeof taskExecutionPath | typeof legacyTaskExecutionPath;
defineProps<{ api?: WecomAccountApi & TaskExecutionApi; verifiedVersions?: string[] }>();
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
  globalThis.history.pushState(null, "", path);
  page.value = path;
}
function pop() { page.value = currentPage(); }
onMounted(() => globalThis.addEventListener("popstate", pop));
onBeforeUnmount(() => globalThis.removeEventListener("popstate", pop));
</script>

<template>
  <WecomAccountPage v-if="page === wecomAccountPath" :api="api" :entry="entry" :session="session"
    @authenticated="remember" @session-lost="session = undefined" @task="navigate(taskExecutionPath)" />
  <TaskExecutionPage v-else :key="page" :api="api" :entry="entry" :session="session"
    :task-path="page" :verified-versions="verifiedVersions"
    @authenticated="remember" @session-lost="session = undefined" @account="navigate(wecomAccountPath)" />
</template>
