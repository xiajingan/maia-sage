<script setup lang="ts">
import { computed, ref, watch, onMounted } from "vue";
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { Detail } from "./action-flow";
import SharingTargets from "./SharingTargets.vue";
import PluginSyncTable from "./PluginSyncTable.vue";
import { readGrants, targetsFor, type Target } from "./plugin-sharing";
const props = defineProps<{
  api: WorkApi;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  plugin: Detail;
}>();
const emit = defineEmits<{ refresh: [] }>();
const { api, session, workspaceId } = props;
const pluginId = props.plugin.id;
const page = useWorkspaceRead<Awaited<ReturnType<WorkApi["sync"]>>>(
  session,
  workspaceId,
);
const people = useWorkspaceRead<Awaited<ReturnType<WorkApi["users"]>>>(
  session,
  workspaceId,
);
const change = useWorkspaceRead<Detail>(session, workspaceId);
const edit = ref(false);
const targets = ref<Target[]>([]);
const grants = computed(() => readGrants(targets.value));
const dirty = computed(
  () =>
    JSON.stringify(targets.value) !==
    JSON.stringify(targetsFor(props.plugin.grants ?? [])),
);
const pending = ref<string>();
const note = ref("");
watch(
  () => session.state.session,
  () => {
    targets.value = [];
    edit.value = false;
    note.value = "";
    pending.value = undefined;
  },
  { flush: "sync" },
);
function load(more = false) {
  const before = more ? page.result.value : undefined;
  note.value = "";
  return page.read(async (token, signal) => {
    const data = await api.sync(
      token,
      pluginId,
      { workspaceId, cursor: before?.nextCursor ?? undefined },
      signal,
    );
    const rows = new Map(
      [...(before?.items ?? []), ...data.items].map((r) => [r.terminalId, r]),
    );
    return { ...data, items: Array.from(rows.values()) };
  }, !!before);
}
async function reconcile(terminalId: string) {
  if (page.busy.value) return;
  pending.value = terminalId;
  note.value = "";
  const before = page.result.value;
  if (!before) return;
  await page.read(async (token, signal) => {
    const row = await api.reconcileSync(
      token,
      pluginId,
      { workspaceId, terminalId },
      signal,
    );
    if (row.terminalId !== terminalId) throw new Error("Unexpected terminal");
    return {
      ...before,
      items: before.items.map((item) =>
        item.terminalId === terminalId ? row : item,
      ),
    };
  }, true);
  pending.value = undefined;
  if (page.result.value && !page.failure.value)
    note.value = "已重新核对终端 " + terminalId + " 的同步目标。";
}
function loadUsers() {
  const before = people.result.value;
  return people.read(async (token, signal) => {
    const users = await api.users(
      token,
      workspaceId,
      signal,
      before?.nextCursor ?? undefined,
    );
    return { ...users, items: [...(before?.items ?? []), ...users.items] };
  }, !!before);
}
function startEdit() {
  targets.value = targetsFor(props.plugin.grants ?? []);
  edit.value = true;
  if (!people.result.value) void loadUsers();
}
async function save() {
  const { accessRevision } = props.plugin;
  if (
    !edit.value ||
    !dirty.value ||
    !grants.value ||
    !accessRevision ||
    change.busy.value
  )
    return;
  const body = {
    workspaceId,
    grants: grants.value,
    accessRevision,
    commandId: globalThis.crypto.randomUUID(),
  };
  await change.read((token, signal) =>
    api.setAccess(token, pluginId, body, signal),
  );
  if (change.result.value) emit("refresh");
}
onMounted(() => {
  if (props.plugin.publishedVersion) void load();
});
</script>
<template>
  <section
    class="plugin-management"
    aria-label="插件管理"
  >
    <h2>归属与使用范围</h2>
    <p>
      {{ plugin.source === "external" ? "外部签名包 · 内容只读" : "自建插件" }}
      · 工作空间 {{ plugin.ownerWorkspaceId
      }}<template v-if="plugin.ownerUserId">
        · 用户 {{ plugin.ownerUserId }}
      </template>
    </p>
    <template v-if="!edit">
      <ul v-if="plugin.grants?.length">
        <li
          v-for="target in targetsFor(plugin.grants)"
          :key="target.kind + target.id"
        >
          {{ target.kind === "user" ? "用户" : "工作空间" }} {{ target.id
          }}{{
            target.kind === "tree"
              ? " 及全部下级"
              : target.kind === "workspace"
                ? " 仅本级"
                : ""
          }}
        </li>
      </ul>
      <p v-else>
        仅所有者可用
      </p>
      <button
        v-if="plugin.accessRevision && plugin.grants"
        type="button"
        @click="startEdit"
      >
        调整使用范围
      </button>
    </template>
    <form
      v-else
      @submit.prevent="save"
    >
      <fieldset :disabled="change.busy.value || !!change.failure.value">
        <legend>共享整个插件，包括已发布的动作和资源</legend>
        <SharingTargets
          v-model="targets"
          users-list="plugin-users"
        />
        <datalist id="plugin-users">
          <option
            v-for="user in people.result.value?.items"
            :key="user.userId"
            :value="user.userId"
          >
            {{ user.loginName }}
          </option>
        </datalist>
        <button
          v-if="people.result.value?.nextCursor"
          type="button"
          :disabled="people.busy.value"
          @click="loadUsers"
        >
          加载更多用户
        </button>
        <button
          type="button"
          :disabled="targets.length >= 128"
          @click="targets.push({ kind: 'user', id: '' })"
        >
          添加共享对象
        </button>
        <p
          v-if="!grants"
          role="alert"
        >
          请填写有效编号，同一对象只能添加一次。
        </p>
        <p>保存后终端按新范围自动同步，失去使用权的终端将清理整个插件。</p>
        <button
          type="submit"
          class="primary"
          :disabled="!dirty || !grants"
        >
          {{ change.busy.value ? "正在保存…" : "确认使用范围" }}
        </button>
        <button
          type="button"
          @click="edit = false"
        >
          取消
        </button>
      </fieldset>
      <p
        v-if="change.failure.value"
        role="alert"
      >
        {{
          change.failure.value === "denied"
            ? "无权修改此插件。"
            : "未能确认保存结果，请重新读取范围，核对后再修改。"
        }}
        <button
          type="button"
          @click="emit('refresh')"
        >
          重新读取
        </button>
      </p>
    </form>
    <h2>终端自动同步</h2>
    <p>
      按终端所有者的使用权同步。安装成功后，仍需核对终端当前加载的版本与执行能力。
    </p>
    <p v-if="!plugin.publishedVersion">
      尚无生效版本。
    </p>
    <template v-else>
      <button
        type="button"
        :disabled="page.busy.value"
        @click="load()"
      >
        刷新状态
      </button>
      <p role="status">
        {{
          page.busy.value
            ? pending
              ? "正在核对终端 " + pending + "…"
              : "正在读取同步状态…"
            : note
        }}
      </p>
      <p
        v-if="page.failure.value"
        role="alert"
      >
        {{
          page.failure.value === "denied"
            ? "无权查看终端同步状态。"
            : "同步状态暂时无法核对，请刷新后重试。"
        }}
      </p>
      <template v-else-if="page.result.value">
        <PluginSyncTable
          v-if="page.result.value.items.length"
          :items="page.result.value.items"
          :busy="page.busy.value"
          @check="reconcile"
        />
        <p v-else>
          当前没有可查看的终端同步记录。
        </p>
        <button
          v-if="page.result.value.nextCursor"
          type="button"
          :disabled="page.busy.value"
          @click="load(true)"
        >
          更多终端
        </button>
      </template>
    </template>
  </section>
</template>
<style scoped>
.plugin-management {
  margin-block: var(--space-5);
  overflow-wrap: anywhere;
}
.plugin-management h2 {
  margin-block-start: var(--space-5);
}
.plugin-management fieldset {
  min-width: 0;
  padding: var(--space-3);
  border: var(--line-thin) solid var(--color-line);
}
</style>
