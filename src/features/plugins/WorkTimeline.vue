<script setup lang="ts">
import { computed } from "vue";
import type { Release, Action, Resource } from "./action-flow";
const props = defineProps<{
  member?: Action | Resource;
  items: Release[];
  canManage: boolean;
  dirty: boolean;
  more?: boolean;
  resourcePicker?: boolean;
  busy?: boolean;
}>();
const emit = defineEmits<{
  restore: [release: Release];
  pick: [release: Release];
  discard: [];
  preview: [release: Release];
  load: [];
}>();
const visible = computed(() =>
  props.items
    .filter((item) => !props.resourcePicker || item.kind === "resource")
    .filter(
      (item) =>
        !props.member ||
        (item.id === props.member.id &&
          item.kind ===
            ("steps" in props.member.definition ? "action" : "resource")),
    )
    .sort((a, b) =>
      props.member ? b.memberVersion - a.memberVersion : b.version - a.version,
    ),
);
const previous = computed(() =>
  visible.value.find(
    (item) => item.memberVersion < (props.member?.version ?? 0),
  ),
);
const format = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Shanghai",
});
</script>
<template>
  <section
    class="work-stack"
    aria-label="版本时间线"
  >
    <small>仅列出成功发布的版本。版本名采用内容修改时间（北京时间）。</small>
    <div
      v-if="member?.version && canManage"
      class="actions"
    >
      <button
        type="button"
        :disabled="!previous || busy"
        @click="previous && emit('restore', previous)"
      >
        还原上一版
      </button>
      <button
        type="button"
        :disabled="(!dirty && !member.hasDraft) || busy"
        @click="emit('discard')"
      >
        还原当前版本
      </button>
    </div>
    <div
      v-for="release in visible"
      :key="release.versionLabel + release.id + release.memberVersion"
      class="flow-route"
    >
      <div>
        <strong>{{ release.versionLabel }}</strong>
        <p>
          {{ release.kind === "action" ? "Action" : "Resource" }} ·
          {{ release.name }} · v{{ release.memberVersion
          }}{{
            release.memberVersion === member?.version ? "（当前发布）" : ""
          }}
        </p>
        <small v-if="release.sourcePluginId">从 {{ release.sourcePluginId }} v{{
          release.sourceVersion
        }}
          移入</small>
        <small v-if="release.targetPluginId">移至 {{ release.targetPluginId }} v{{ release.targetVersion }}</small>
        <small v-if="Number.isFinite(Date.parse(release.publishedAt))">发布于 {{ format.format(new Date(release.publishedAt))
        }}{{
          release.restoredFrom ? " · 还原自 v" + release.restoredFrom : ""
        }}</small>
      </div>
      <div class="actions">
        <button
          type="button"
          :disabled="busy"
          @click="emit('preview', release)"
        >
          查看内容
        </button>
        <button
          v-if="resourcePicker && !release.targetPluginId"
          type="button"
          :disabled="busy"
          @click="emit('pick', release)"
        >
          选择此版本
        </button>
        <button
          v-if="member && release.memberVersion !== member.version && canManage"
          type="button"
          :disabled="busy"
          @click="emit('restore', release)"
        >
          还原到草稿
        </button>
      </div>
    </div>
    <p v-if="!visible.length && !busy">
      {{ more ? "本页没有该成员的记录，请加载更早版本。" : "尚无发布记录。" }}
    </p>
    <button
      v-if="more"
      type="button"
      :disabled="busy"
      @click="emit('load')"
    >
      加载更早版本
    </button>
  </section>
</template>
