<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { ListContactDepartmentsResponse } from "maia-mud-client";
import type { WecomApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import type { DepartmentNameSelection } from "./name-context";

const props = defineProps<{
  api: WecomApi;
  session: ReturnType<typeof createSessionController>;
  instanceId: string;
  scopeVersion?: string;
  syncId?: string;
  syncVersion?: string;
  selected?: string;
  disabled: boolean;
  namesActive: boolean;
  namedDepartments: ReadonlySet<string>;
  corpId?: string;
}>();
const emit = defineEmits<{
  select: [departmentId?: string];
  directory: [selection?: DepartmentNameSelection];
}>();
const rows = shallowRef<ListContactDepartmentsResponse["items"]>([]);
const cursor = ref<string>();
const currentCursor = ref<string>();
const busy = ref(false);
const failure = ref(false);
let request: globalThis.AbortController | undefined;

const labels = computed(() => {
  const byId = new Map(rows.value.map((row) => [row.id, row]));
  return rows.value.map(({ id }) => {
    const path: string[] = [];
    const visited = new Set<string>();
    let current = byId.get(id);
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      path.unshift(current.id);
      if (current.parentId && !byId.has(current.parentId))
        path.unshift(current.parentId);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return { id, path };
  });
});

async function load(after?: string) {
  const fetchDirectory = props.api.listContactDepartments;
  const { instanceId, scopeVersion, syncId } = props;
  if (!fetchDirectory || !scopeVersion || busy.value) return;
  const attempt = new globalThis.AbortController();
  request = attempt;
  const { signal } = attempt;
  busy.value = true;
  failure.value = false;
  try {
    const page = await props.session.withAccess(signal, (token) =>
      fetchDirectory(token, instanceId, after, signal),
    );
    if (signal.aborted) return;
    if (!page || page.accessState !== "active" || page.scopeVersion !== scopeVersion ||
        (page.directoryVersion && page.directoryVersion !== syncId)) {
      rows.value = [];
      cursor.value = undefined;
      emit("directory", { instanceId, scopeVersion, syncId, departmentIds: [] });
      return;
    }
    rows.value = page.items;
    currentCursor.value = after;
    cursor.value = page.nextCursor ?? undefined;
    emit("directory", {
      instanceId, scopeVersion, syncId,
      directoryVersion: page.directoryVersion,
      // A 50-row directory page can add a parent per row. Keep one slot for
      // the member filter when its department belongs to another page.
      departmentIds: [...new Set([
        ...labels.value.map((row) => row.id),
        ...labels.value.flatMap((row) => row.path),
      ])].slice(0, 99),
    });
  } catch {
    if (!signal.aborted) {
      rows.value = [];
      cursor.value = undefined;
      failure.value = true;
      emit("directory", { instanceId, scopeVersion, syncId, departmentIds: [] });
    }
  } finally {
    if (request === attempt) busy.value = false;
  }
}
watch(
  () => [props.instanceId, props.scopeVersion, props.syncId, props.syncVersion] as const,
  () => {
    request?.abort();
    busy.value = false;
    rows.value = [];
    cursor.value = undefined;
    currentCursor.value = undefined;
    failure.value = false;
    emit("directory");
    void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => request?.abort());
</script>

<template>
  <div
    v-if="labels.length || selected || failure"
    class="contact-toolbar"
  >
    <details>
      <summary>按部门筛选</summary>
      <p v-if="namesActive">
        若名称位置仅显示编号，表示当前名称受限。
      </p>
      <ul
        class="department-options"
        aria-label="授权部门"
      >
        <li>
          <button
            type="button"
            :aria-pressed="!selected"
            :disabled="disabled || busy"
            @click="emit('select')"
          >
            全部授权人员
          </button>
        </li>
        <li v-if="selected && !labels.some((row) => row.id === selected)">
          <p>当前筛选：部门 {{ selected }}</p>
        </li>
        <li
          v-for="row in labels"
          :key="row.id"
        >
          <button
            type="button"
            :aria-pressed="selected === row.id"
            :disabled="disabled || busy"
            @click="emit('select', row.id)"
          >
            <template
              v-for="(id, index) in row.path"
              :key="id"
            >
              <span
                v-if="index"
                aria-hidden="true"
              > → </span>
              <ww-open-data
                v-if="namesActive && corpId && namedDepartments.has(id)"
                :key="`${corpId}:${id}`"
                type="departmentName"
                :openid="id"
                :corpid="corpId"
              />
              <span v-else>部门 {{ id }}（名称受限）</span>
            </template>
          </button>
        </li>
      </ul>
      <div class="terminal-actions">
        <button
          v-if="currentCursor"
          :disabled="busy"
          type="button"
          @click="load()"
        >
          返回部门首页
        </button>
        <button
          v-if="cursor"
          :disabled="busy"
          type="button"
          @click="load(cursor)"
        >
          更多部门
        </button>
        <button
          v-if="failure"
          :disabled="busy"
          type="button"
          @click="load(currentCursor)"
        >
          重新读取部门
        </button>
      </div>
    </details>
  </div>
</template>

<style scoped>
.department-options {
  display: grid;
  gap: var(--space-2);
  list-style: none;
  max-block-size: 14rem;
  overflow: auto;
  padding: 0;
}

.department-options button {
  text-align: start;
}

.department-options button[aria-pressed="true"] {
  font-weight: var(--weight-medium);
}
</style>
