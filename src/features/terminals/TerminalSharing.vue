<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { TerminalAccessApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import SharingTargets from "../plugins/SharingTargets.vue";
import { readGrants, targetsFor, type Target } from "../plugins/plugin-sharing";
const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  terminalId: string;
  readSharing: TerminalAccessApi["getTerminalSharing"];
  writeSharing: TerminalAccessApi["setTerminalSharing"];
}>();
const emit = defineEmits<{ changed: [] }>();
const { controller, workspaceId, terminalId } = props;
const { result, busy, failure, read, clear } = useWorkspaceRead<
  Awaited<ReturnType<typeof props.readSharing>>
>(controller, workspaceId);
const targets = ref<Target[]>([]);
const owner = ref("");
const confirmed = ref(false);
const saved = ref(false);
const grants = computed(() => readGrants(targets.value));
const transfer = computed(
  () => !!result.value && owner.value !== (result.value.ownerUserId ?? ""),
);
const dirty = computed(
  () =>
    transfer.value ||
    JSON.stringify(grants.value) !== JSON.stringify(result.value?.grants),
);
watch(
  [targets, owner],
  () => {
    confirmed.value = false;
    saved.value = false;
  },
  { deep: true },
);
watch(result, (row) => {
  targets.value = targetsFor(row?.grants ?? []);
  owner.value = row?.ownerUserId ?? "";
});
function load() {
  return read((token, signal) => props.readSharing(token, terminalId, signal));
}
async function save() {
  const old = result.value;
  if (
    !old ||
    busy.value ||
    !grants.value ||
    !dirty.value ||
    (transfer.value && !confirmed.value)
  )
    return;
  const body = {
    revision: old.revision,
    ownerUserId: owner.value || null,
    grants: grants.value,
  };
  await read(
    (token, signal) => props.writeSharing(token, terminalId, body, signal),
    true,
  );
  if (!failure.value && result.value !== old && result.value) {
    saved.value = true;
    emit("changed");
  }
}
</script>
<template>
  <section aria-label="终端归属与共享">
    <button
      v-if="!result"
      :disabled="busy"
      @click="load"
    >
      查看归属与使用范围
    </button>
    <p
      v-if="failure"
      role="alert"
    >
      {{
        failure === "denied"
          ? "无权管理此终端的使用范围。"
          : "请重新读取终端状态，核对管理权限和使用范围。"
      }}
    </p>
    <form
      v-if="result"
      @submit.prevent="save"
    >
      <fieldset :disabled="busy || !!failure">
        <legend>终端归属与使用范围</legend>
        <p>
          当前归属
          {{
            result.ownerUserId
              ? "用户 " + result.ownerUserId
              : "工作空间 " + result.ownerWorkspaceId
          }}
        </p>
        <label v-if="controller.state.session?.membership.role === 'manager'">所有者用户编号（留空归当前工作空间）
          <input
            v-model.trim="owner"
            inputmode="numeric"
            pattern="[1-9][0-9]{0,18}"
          >
        </label>
        <p>终端按所有者同步插件。获得终端使用权不会自动获得插件使用权。</p>
        <SharingTargets v-model="targets" />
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
          请核对编号，不可重复添加同一个共享对象。
        </p>
        <p v-if="transfer">
          <label><input
            v-model="confirmed"
            type="checkbox"
          >已暂停终端并解除账号绑定。确认移交后清理原使用期插件和本地执行记录，按上方范围重新授权。</label>
        </p>
        <button
          type="submit"
          :disabled="!dirty || !grants || (transfer && !confirmed)"
        >
          保存终端使用范围
        </button>
      </fieldset>
      <button
        type="button"
        :disabled="busy"
        @click="clear"
      >
        关闭
      </button>
      <button
        v-if="failure"
        type="button"
        @click="load"
      >
        重新读取
      </button>
      <p
        v-if="saved"
        role="status"
      >
        终端使用范围已保存。
      </p>
    </form>
  </section>
</template>
<style scoped>
section {
  padding: var(--space-3);
  overflow-wrap: anywhere;
}
fieldset {
  min-width: 0;
  border: var(--line-thin) solid var(--color-line);
  padding: var(--space-3);
}
input {
  max-width: 100%;
}
button {
  margin: var(--space-2);
}
</style>
