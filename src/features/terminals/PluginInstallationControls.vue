<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from "vue";
import { withPaginationFocus } from "../../ui/pagination-focus";
import { ownsPluginInstallTarget, type PluginInstallationsPanelState } from "./plugin-installations";

const props = defineProps<{ panel: PluginInstallationsPanelState }>();
defineEmits<{ close: [] }>();
const { catalog, versions, selected, targets, terminals, submitting, canWrite, maxTargets, unknown } = props.panel;
const { busy, failure } = catalog;
const heading = useTemplateRef("heading");
const hasTarget = computed(() => Array.from(terminals.value.values()).some(ownsPluginInstallTarget));
const optionKey = ({ id, version }: { id: string; version: number }) => `${id}:${version}`;
const selectedKey = computed(() => selected.value ? optionKey(selected.value) : "");
function choose(event: globalThis.Event) {
  const value = (event.target as globalThis.HTMLSelectElement).value;
  void props.panel.choose(versions.value.find(item => optionKey(item) === value));
}
function submit() {
  return withPaginationFocus(
    props.panel.submit,
    () => globalThis.document.getElementById("plugin-install-progress"),
  );
}
onMounted(() => heading.value?.focus());
</script>

<template>
  <section
    class="panel feature-section notice"
    aria-labelledby="plugin-install-title"
  >
    <h2
      id="plugin-install-title"
      ref="heading"
      tabindex="-1"
    >
      Plugin 安装
    </h2>
    <p
      v-if="busy"
      role="status"
    >
      正在读取可下发的 Plugin 版本…
    </p>
    <p
      v-else-if="failure === 'denied'"
      role="alert"
    >
      当前无权查看此工作空间的 Plugin 版本。
    </p>
    <div v-else-if="failure === 'unavailable'">
      <p role="alert">
        暂时无法读取 Plugin 版本。
      </p>
      <button
        type="button"
        @click="panel.open"
      >
        重试读取版本
      </button>
    </div>
    <p
      v-else-if="!versions.length"
      role="status"
    >
      当前没有已启用的签名 Plugin 版本，可从 Plugin 目录登记并启用。
    </p>
    <div
      v-else
      class="plugin-install-toolbar"
    >
      <label for="terminal-plugin-version">Plugin 版本</label>
      <select
        id="terminal-plugin-version"
        :value="selectedKey"
        :disabled="submitting"
        @change="choose"
      >
        <option value="">
          请选择
        </option>
        <option
          v-for="item in versions"
          :key="optionKey(item)"
          :value="optionKey(item)"
        >
          {{ item.id }} · v{{ item.version }}
        </option>
      </select>
    </div>
    <template v-if="selected && hasTarget">
      <p role="status">
        从终端列表勾选，单批最多 {{ maxTargets }} 台。已选择 {{ targets.length }} 台。
      </p>
      <ul
        v-if="targets.length"
        class="actions plugin-install-items"
        aria-label="已选择终端"
      >
        <li
          v-for="target in targets"
          :key="target.terminalId"
        >
          <button
            type="button"
            :disabled="submitting || Boolean(unknown)"
            :aria-label="'移除 ' + (target.displayName ?? target.hostname)"
            @click="panel.remove(target.terminalId)"
          >
            {{ target.displayName ?? target.hostname }} ×
          </button>
        </li>
      </ul>
    </template>
    <div class="actions">
      <button
        v-if="selected && hasTarget && !unknown"
        type="button"
        class="primary"
        :disabled="!canWrite || panel.progress.busy.value || !targets.length"
        @click="submit"
      >
        {{ submitting ? "正在提交…" : "安排安装" }}
      </button>
      <button
        type="button"
        :disabled="submitting"
        @click="$emit('close')"
      >
        关闭安装面板
      </button>
    </div>
  </section>
</template>
