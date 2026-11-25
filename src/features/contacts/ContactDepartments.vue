<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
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

const expanded = ref(new Set<string>());
const focused = ref<string>();
const tree = ref<globalThis.HTMLElement>();
const all = "all";
let expandedScope: string | undefined;
let restoreFocus = false;

type Branch = { id: string; parent?: string; selectable: boolean; children: Branch[] };

const rootNodes = computed(() => {
  const branches = new Map<string, Branch>();
  for (const row of rows.value) {
    branches.set(row.id, { id: row.id, selectable: true, children: [] });
  }
  const parents = new Map(rows.value.map((row) => [row.id, row.parentId]));
  for (const row of rows.value) {
    const visited = new Set([row.id]);
    let ancestor = row.parentId;
    while (ancestor && !visited.has(ancestor)) {
      visited.add(ancestor);
      ancestor = parents.get(ancestor) ?? null;
    }
    if (!row.parentId || ancestor) continue;
    branches.get(row.id)!.parent = row.parentId;
    if (!branches.has(row.parentId)) {
      branches.set(row.parentId, { id: row.parentId, selectable: false, children: [] });
    }
  }
  const roots: Branch[] = [{ id: all, selectable: true, children: [] }];
  for (const branch of branches.values()) {
    if (branch.parent) branches.get(branch.parent)!.children.push(branch);
    else roots.push(branch);
  }
  return roots;
});

const treeNodes = computed(() => {
  const nodesInOrder: Array<Branch & { level: number; index: number; siblings: number; shown: boolean }> = [];
  function append(nodes: Branch[], level: number, shown: boolean) {
    nodes.forEach((node, index) => {
      nodesInOrder.push({ ...node, level, index: index + 1, siblings: nodes.length, shown });
      append(node.children, level + 1, shown && expanded.value.has(node.id));
    });
  }
  append(rootNodes.value, 1, true);
  return nodesInOrder;
});
const visibleNodes = computed(() => treeNodes.value.filter((node) => node.shown));

const tabStop = computed(() => {
  const id = focused.value ?? props.selected ?? all;
  return visibleNodes.value.some((node) => node.id === id) ? id : all;
});

function focusNode(id: string) {
  focused.value = id;
  void nextTick(() => tree.value?.querySelector<globalThis.HTMLElement>(`[data-node="${id}"]`)?.focus());
}

function toggle(id: string) {
  const next = new Set(expanded.value);
  if (!next.delete(id)) next.add(id);
  expanded.value = next;
  focusNode(id);
}

function selectNode(node: Branch) {
  if (!node.selectable || props.disabled || busy.value) return;
  emit("select", node.id === all ? undefined : node.id);
}

function clickNode(event: globalThis.MouseEvent, node: Branch) {
  const target = event.target;
  if (!node.selectable || (node.children.length && target instanceof globalThis.Element && target.closest(".department-toggle"))) {
    toggle(node.id);
    return;
  }
  focusNode(node.id);
  selectNode(node);
}

function treeKey(event: globalThis.KeyboardEvent, node: Branch) {
  const nodes = visibleNodes.value;
  const index = nodes.findIndex((item) => item.id === node.id);
  switch (event.key) {
    case "ArrowDown": if (nodes[index + 1]) focusNode(nodes[index + 1]!.id); break;
    case "ArrowUp": if (nodes[index - 1]) focusNode(nodes[index - 1]!.id); break;
    case "Home": focusNode(nodes[0]!.id); break;
    case "End": focusNode(nodes.at(-1)!.id); break;
    case "ArrowRight":
      if (node.children.length) {
        if (expanded.value.has(node.id)) focusNode(node.children[0]!.id);
        else toggle(node.id);
      }
      break;
    case "ArrowLeft":
      if (expanded.value.has(node.id)) toggle(node.id);
      else if (node.parent) focusNode(node.parent);
      break;
    case "Enter":
    case " ":
      if (node.selectable) selectNode(node);
      else if (node.children.length) toggle(node.id);
      break;
    default: return;
  }
  event.preventDefault();
}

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
        ...page.items.map((row) => row.id),
        ...page.items.flatMap((row) => row.parentId ? [row.parentId] : []),
      ])].slice(0, 99),
    });
    if (restoreFocus) {
      restoreFocus = false;
      void nextTick(() => {
        const active = globalThis.document.activeElement;
        if (active === globalThis.document.body || tree.value?.contains(active))
          focusNode(tabStop.value);
      });
    }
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
    restoreFocus ||= tree.value?.contains(globalThis.document.activeElement) ?? false;
    if (props.scopeVersion) {
      const confirmed = JSON.stringify([props.instanceId, props.scopeVersion]);
      if (confirmed !== expandedScope) {
        expandedScope = confirmed;
        expanded.value = new Set();
        focused.value = undefined;
      }
    }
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
  <aside
    v-if="rows.length || selected || failure || busy"
    class="department-filter"
    aria-labelledby="departments-title"
  >
    <h3 id="departments-title">
      按部门筛选
    </h3>
    <p
      v-if="busy && !rows.length"
      class="muted"
      role="status"
    >
      正在读取部门…
    </p>
    <p
      v-if="selected && !visibleNodes.some((node) => node.id === selected)"
      class="muted"
    >
      当前筛选：部门 {{ selected }}
    </p>
    <ul
      ref="tree"
      class="department-options"
      role="tree"
      aria-label="授权部门"
      :aria-busy="busy"
    >
      <li
        v-for="node in treeNodes"
        :key="node.id"
        :data-node="node.id"
        :hidden="!node.shown"
        role="treeitem"
        :aria-level="node.level"
        :aria-posinset="node.index"
        :aria-setsize="node.siblings"
        :aria-expanded="node.children.length ? expanded.has(node.id) : undefined"
        :aria-selected="node.selectable ? (selected ?? all) === node.id : undefined"
        :aria-disabled="node.selectable && (disabled || busy) ? true : undefined"
        :tabindex="tabStop === node.id ? 0 : -1"
        :style="{ '--department-depth': node.level - 1 }"
        @focus="focused = node.id"
        @keydown="treeKey($event, node)"
        @click="clickNode($event, node)"
      >
        <span
          class="department-toggle"
          aria-hidden="true"
        >
          <span
            v-if="node.children.length"
            class="department-chevron"
          />
        </span>
        <span
          v-if="node.id === all"
          class="department-label"
        >全部授权人员</span>
        <ww-open-data
          v-else-if="namesActive && corpId && namedDepartments.has(node.id)"
          :key="`${corpId}:${node.id}`"
          class="department-label"
          type="departmentName"
          :openid="node.id"
          :corpid="corpId"
        />
        <span
          v-else
          class="department-label"
        >部门 {{ node.id }}（名称受限）</span>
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
  </aside>
</template>
