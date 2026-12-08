<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import type { ListContactDepartmentsResponse } from "maia-mud-client";
import Button from "primevue/button";
import CursorPagination from "../../ui/CursorPagination.vue";
import Tree, {
  type TreeExpandedKeys,
  type TreePassThroughOptions,
} from "primevue/tree";
import type { TreeNode } from "primevue/treenode";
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
  namesPending?: boolean;
  nameIssues?: ReadonlyMap<string, string>;
  namedDepartments: ReadonlySet<string>;
  corpId?: string;
}>();
const emit = defineEmits<{
  select: [departmentId?: string];
  directory: [selection?: DepartmentNameSelection];
  departmentNameMounted: [element: globalThis.Element];
}>();
const rows = shallowRef<ListContactDepartmentsResponse["items"]>([]);
const cursor = ref<string>();
const currentCursor = ref<string>();
const busy = ref(false);
const failure = ref(false);
let request: globalThis.AbortController | undefined;

const expanded = ref<TreeExpandedKeys>({});
const filter = ref<globalThis.HTMLElement>();
const all = "all";
const selection = computed(() => ({ [props.selected ?? all]: true }));
let expandedScope: string | undefined;
let restoreFocusKey: string | undefined;

function fallbackLabel(id: string) {
  const fallback = `部门 ${id}`;
  if (props.namesPending) return fallback;
  return `${fallback}（${props.nameIssues?.get(id) ?? "名称受限"}）`;
}
const showsName = (id: string) =>
  props.namesActive && props.corpId && props.namedDepartments.has(id);

const rootNodes = computed(() => {
  const branches = new Map<string, TreeNode>();
  for (const row of rows.value) {
    branches.set(row.id, { key: row.id, label: fallbackLabel(row.id) });
  }
  const parents = new Map(rows.value.map((row) => [row.id, row.parentId]));
  const parentByKey = new Map<string, string>();
  for (const row of rows.value) {
    const visited = new Set([row.id]);
    let ancestor = row.parentId;
    while (ancestor && !visited.has(ancestor)) {
      visited.add(ancestor);
      ancestor = parents.get(ancestor) ?? null;
    }
    if (!row.parentId || ancestor) continue;
    parentByKey.set(row.id, row.parentId);
    if (!branches.has(row.parentId)) {
      branches.set(row.parentId, {
        key: row.parentId,
        label: fallbackLabel(row.parentId),
        selectable: false,
      });
    }
  }
  const roots: TreeNode[] = [{ key: all, label: "全部授权人员" }];
  for (const branch of branches.values()) {
    const parent = branches.get(parentByKey.get(branch.key) ?? "");
    if (parent) (parent.children ??= []).push(branch);
    else roots.push(branch);
  }
  return roots;
});

const selectedVisible = computed(() => {
  function includesSelection(nodes: TreeNode[]): boolean {
    return nodes.some((node) =>
      node.key === props.selected ||
      (node.children && expanded.value[node.key] && includesSelection(node.children)),
    );
  }
  return includesSelection(rootNodes.value);
});

const treeParts = computed<TreePassThroughOptions>(() => ({
  rootChildren: { "aria-busy": busy.value },
  node: ({ context }) => ({
    "data-node": context.node.key,
    // The official element supplies the name without Sage reading its contents.
    "aria-label": showsName(context.node.key) ? undefined : context.node.label,
    "aria-labelledby": showsName(context.node.key)
      ? `directory-name-${context.node.key}`
      : undefined,
    "aria-expanded": context.leaf ? undefined : context.expanded,
    "aria-checked": undefined,
    "aria-setsize": undefined,
    "aria-selected": context.node.selectable === false ? undefined : context.selected,
    "aria-disabled": context.node.selectable !== false && (props.disabled || busy.value)
      ? true
      : undefined,
  }),
  nodeLabel: ({ context }) => ({ id: `directory-name-${context.node.key}` }),
  nodeToggleButton: { "aria-hidden": true },
}));

function selectNode(node: TreeNode) {
  if (props.disabled || busy.value) return;
  emit("select", node.key === all ? undefined : node.key);
}

function departmentNameRef(element: globalThis.Element | ComponentPublicInstance | null) {
  if (element instanceof globalThis.Element)
    void nextTick(() => {
      if (element.isConnected) emit("departmentNameMounted", element);
    });
}

function supplementTreeNavigation(event: globalThis.KeyboardEvent) {
  if (!["Home", "End", "ArrowRight"].includes(event.key)) return;
  if (!(event.target instanceof globalThis.Element)) return;
  const current = event.target.closest<globalThis.HTMLElement>("[data-node]");
  if (!current) return;
  // PrimeVue 4.5 handles expansion and the main roving focus behavior.
  // Keep the existing shortcuts and let Right reach an already expanded branch.
  const nodes = filter.value?.querySelectorAll<globalThis.HTMLElement>("[data-node]");
  const target = event.key === "ArrowRight"
    ? current.querySelector<globalThis.HTMLElement>(':scope > [role="group"] > [data-node]')
    : nodes?.[event.key === "Home" ? 0 : nodes.length - 1];
  if (!target) return;
  current.tabIndex = -1;
  target.tabIndex = 0;
  target.focus();
  event.preventDefault();
}

function restoreTreeFocus() {
  const key = restoreFocusKey;
  restoreFocusKey = undefined;
  if (!key) return;
  void nextTick(() => {
    if (globalThis.document.activeElement !== globalThis.document.body) return;
    const node = filter.value?.querySelector<globalThis.HTMLElement>(`[data-node="${key}"]`) ??
      filter.value?.querySelector<globalThis.HTMLElement>(`[data-node="${all}"]`);
    node?.focus();
  });
}

async function turnPage(after?: string) {
  if (busy.value) return;
  restoreFocusKey = props.selected ?? all;
  await load(after);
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
    restoreTreeFocus();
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
    const active = globalThis.document.activeElement;
    if (filter.value?.contains(active))
      restoreFocusKey = active?.closest("[data-node]")?.getAttribute("data-node") ?? undefined;
    if (props.scopeVersion) {
      const confirmed = JSON.stringify([props.instanceId, props.scopeVersion]);
      if (confirmed !== expandedScope) {
        expandedScope = confirmed;
        expanded.value = {};
        if (restoreFocusKey) restoreFocusKey = all;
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
    v-if="scopeVersion && (rows.length || selected || failure || busy)"
    ref="filter"
    class="department-filter"
    aria-labelledby="departments-title"
    @keydown="supplementTreeNavigation"
  >
    <h2 id="departments-title">
      按部门筛选
    </h2>
    <p
      v-if="busy && !rows.length"
      class="muted"
      role="status"
    >
      正在读取部门…
    </p>
    <p
      v-if="selected && !selectedVisible"
      class="muted"
    >
      当前筛选：部门 {{ selected }}
    </p>
    <Tree
      v-model:expanded-keys="expanded"
      class="department-tree"
      :value="rootNodes"
      :selection-keys="selection"
      selection-mode="single"
      scroll-height="var(--department-sidebar-width)"
      aria-label="授权部门"
      :pt="treeParts"
      @node-select="selectNode"
    >
      <template #default="{ node }">
        <ww-open-data
          v-if="showsName(node.key)"
          :key="`${corpId}:${node.key}`"
          :ref="departmentNameRef"
          class="department-name"
          type="departmentName"
          :openid="node.key"
          :corpid="corpId"
        />
        <span v-else>{{ node.label }}</span>
      </template>
    </Tree>
    <CursorPagination
      aria-label="部门分页"
      first-label="返回部门首页"
      next-label="更多部门"
      :has-first="!!currentCursor"
      :has-next="!!cursor"
      :busy="busy"
      @first="turnPage()"
      @next="turnPage(cursor)"
    />
    <div
      v-if="failure"
      class="terminal-actions"
    >
      <Button
        :disabled="busy"
        type="button"
        label="重新读取部门"
        severity="secondary"
        outlined
        @click="load(currentCursor)"
      />
    </div>
  </aside>
</template>

<style scoped>
.department-filter h2 {
  margin: 0 var(--space-2) var(--space-2);
  font-size: var(--text-section);
}

.department-filter :deep(.pagination) { margin-block-start: var(--space-3); }
.department-tree :deep(.p-tree-node[aria-selected="true"] > .p-tree-node-content) {
  background: var(--color-soft);
  color: var(--color-action);
  border-inline-start-color: var(--color-action);
  font-weight: var(--weight-strong);
}
.department-tree :deep(.p-tree-node[aria-disabled="true"] > .p-tree-node-content) { opacity: var(--opacity-muted); }
.department-tree {
  --p-tree-background: transparent;
  --p-tree-padding: 0;
  --p-tree-indent: var(--space-3);
  min-inline-size: 0;
}

.department-tree :deep(.p-tree-node-content) {
  min-inline-size: 0;
  min-block-size: var(--control-height);
  border-inline-start: var(--focus-width) solid transparent;
}

.department-tree :deep(.p-tree-node-toggle-button) {
  inline-size: var(--control-height);
  block-size: var(--control-height);
}

.department-tree :deep(.p-tree-node-label),
.department-name {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.department-tree :deep(.p-tree-node[aria-level="5"] .p-tree-node-children) {
  padding-inline-start: 0;
}

.department-tree :deep(.p-tree-node:focus-visible > .p-tree-node-content) {
  outline: var(--focus-width) solid var(--color-focus);
  outline-offset: calc(-1 * var(--focus-width));
}
</style>
