<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { ListContactDepartmentsResponse } from "maia-mud-client";
import type { WecomApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";

const props = defineProps<{
  api: WecomApi;
  session: ReturnType<typeof createSessionController>;
  instanceId: string;
  scopeVersion?: string;
  syncVersion?: string;
  selected?: string;
  disabled: boolean;
}>();
const emit = defineEmits<{ select: [departmentId?: string] }>();
const rows = shallowRef<ListContactDepartmentsResponse["items"]>([]);
const cursor = ref<string>();
const busy = ref(false);
const failure = ref(false);
let request: globalThis.AbortController | undefined;

const labels = computed(() => {
  const byId = new Map(rows.value.map((row) => [row.id, row]));
  return rows.value.map(({id}) => {
    const path = [];
    const visited = new Set<string>();
    let current = byId.get(id);
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      path.unshift(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return { id, label: path.map((value) => `部门 ${value}`).join(" → ") };
  });
});

async function load(after?: string) {
  const fetchDirectory = props.api.listContactDepartments;
  const scope = props.scopeVersion;
  if (!fetchDirectory || !scope || busy.value) return;
  const attempt = new globalThis.AbortController();
  request = attempt;
  const { signal } = attempt;
  busy.value = true;
  failure.value = false;
  try {
    const page = await props.session.withAccess(signal, (token) =>
      fetchDirectory(token, props.instanceId, after, signal),
    );
    if (signal.aborted || !page) return;
    if (page.accessState !== "active" || page.scopeVersion !== scope ||
        props.scopeVersion !== scope) {
      rows.value = [];
      cursor.value = undefined;
      return;
    }
    const entries = new Map((after ? rows.value : []).map((row) => [row.id, row]));
    for (const row of page.items) entries.set(row.id, row);
    rows.value = [...entries.values()];
    cursor.value = page.nextCursor ?? undefined;
  } catch {
    if (!signal.aborted) {
      rows.value = [];
      cursor.value = undefined;
      failure.value = true;
    }
  } finally {
    if (request === attempt) busy.value = false;
  }
}
watch(
  () => [props.instanceId, props.scopeVersion, props.syncVersion] as const,
  () => {
    request?.abort();
    busy.value = false;
    rows.value = [];
    cursor.value = undefined;
    failure.value = false;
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
    <label>
      部门
      <select
        :disabled="disabled || busy"
        :value="selected || ''"
        @change="emit('select', ($event.target as HTMLSelectElement).value || undefined)"
      >
        <option value="">全部授权人员</option>
        <option
          v-if="selected && !labels.some((row) => row.id === selected)"
          :value="selected"
        >
          部门 {{ selected }}
        </option>
        <option
          v-for="row in labels"
          :key="row.id"
          :value="row.id"
        >{{ row.label }}</option>
      </select>
    </label>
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
      @click="load(cursor)"
    >
      重新读取部门
    </button>
  </div>
</template>
