<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import type { Target } from "./terminal-sharing";
const targets = defineModel<Target[]>({ required: true });
defineProps<{ usersList?: string }>();
</script>
<template>
  <p v-if="!targets.length">
    没有额外共享对象。保存后仅所有者可用。
  </p>
  <RecordList
    v-if="targets.length"
    compact
    aria-label="共享对象"
  >
    <RecordItem
      v-for="(target, index) in targets"
      :key="index"
      class="target"
    >
      <select
        v-model="target.kind"
        :aria-label="'共享对象类型 ' + (index + 1)"
        @change="target.id = ''"
      >
        <option value="tree">
          工作空间及全部下级
        </option>
        <option value="workspace">
          仅工作空间本级
        </option>
        <option value="user">
          指定用户
        </option>
      </select>
      <input
        v-model.trim="target.id"
        required
        inputmode="numeric"
        :aria-label="
          (target.kind === 'user' ? '用户' : '工作空间') + '编号 ' + (index + 1)
        "
        :placeholder="target.kind === 'user' ? '用户编号' : '工作空间编号'"
        :list="target.kind === 'user' ? usersList : undefined"
      >
      <button
        type="button"
        @click="targets.splice(index, 1)"
      >
        移除
      </button>
    </RecordItem>
  </RecordList>
</template>
<style scoped>
.target {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-block: var(--space-2);
}
.target input,
.target select {
  max-width: 100%;
  min-width: 0;
}
</style>
