<script
  setup
  lang="ts"
  generic="T extends { targetId: string; label: string; remark?: string }"
>
import { nextTick, useTemplateRef } from "vue";
import ListSearch from "./ListSearch.vue";
import CursorPagination from "./CursorPagination.vue";
import RecordList from "./RecordList.vue";
import RecordItem from "./RecordItem.vue";
import "./picker.css";

const props = defineProps<{
  customers?: readonly T[];
  limit: number;
  disabled?: boolean;
  hint?: string;
  busy?: boolean;
  error?: string;
  hasFirst?: boolean;
  hasNext?: boolean;
}>();
const emit = defineEmits<{ search: []; first: []; next: []; retry: [] }>();
const selected = defineModel<T[]>({ required: true });
const query = defineModel<string>("query", { required: true });
const chips = useTemplateRef("chips");
const search = useTemplateRef("search");

function checked(item: T) {
  return selected.value.some((t) => t.targetId === item.targetId);
}
function toggle(item: T) {
  if (checked(item))
    selected.value = selected.value.filter((t) => t.targetId !== item.targetId);
  else if (selected.value.length < props.limit)
    selected.value = [...selected.value, item];
}
async function remove(item: T, index: number) {
  toggle(item);
  await nextTick();
  const buttons = chips.value?.querySelectorAll("button");
  (
    buttons?.[index] ??
    buttons?.[index - 1] ??
    search.value?.querySelector("input")
  )?.focus();
}
function onEnter(event: globalThis.KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  if (!props.busy && !props.disabled) emit("search");
}
</script>

<template>
  <fieldset
    class="people-picker"
    :disabled="disabled"
  >
    <legend>外部客户</legend>
    <div
      ref="search"
      class="picker-search"
    >
      <ListSearch
        v-model="query"
        label="客户姓名或备注"
        :max-length="80"
        autocomplete="off"
        @keydown.enter="onEnter"
      />
      <button
        type="button"
        :disabled="busy"
        @click="emit('search')"
      >
        搜索客户
      </button>
    </div>
    <p
      v-if="hint"
      role="status"
    >
      {{ hint }}
    </p>
    <p
      v-else-if="busy"
      role="status"
    >
      正在查找客户…
    </p>
    <div v-else-if="error">
      <p role="alert">
        {{ error }}
      </p>
      <button
        type="button"
        class="text-action"
        @click="emit('retry')"
      >
        重试搜索
      </button>
    </div>
    <template v-else-if="customers">
      <RecordList
        v-if="customers.length"
        aria-label="客户搜索结果"
        class="picker-options"
      >
        <RecordItem
          v-for="item in customers"
          :key="item.targetId"
          :selected="checked(item)"
        >
          <label class="picker-option">
            <input
              type="checkbox"
              :checked="checked(item)"
              :disabled="selected.length >= limit && !checked(item)"
              @change="toggle(item)"
            >
            <span class="picker-label"><bdi>{{ item.label }}</bdi>
              <small v-if="item.remark"><bdi>{{ item.remark }}</bdi></small>
            </span>
          </label>
        </RecordItem>
      </RecordList>
      <p
        v-else
        role="status"
      >
        没有匹配的客户，请修改关键词或切换账号。
      </p>
      <CursorPagination
        :has-first="!!hasFirst"
        :has-next="!!hasNext"
        :busy="!!busy"
        first-label="返回客户首页"
        next-label="下一页客户"
        @first="emit('first')"
        @next="emit('next')"
      />
    </template>
    <p v-else>
      留空搜索可浏览当前账号的客户。
    </p>
    <p role="status">
      已选择 {{ selected.length }} / {{ limit }} 位客户<span
        v-if="selected.length"
      >，按以下顺序执行</span>
    </p>
    <div
      v-if="selected.length"
      ref="chips"
    >
      <RecordList
        inline
        aria-label="已选客户"
      >
        <RecordItem
          v-for="(item, index) in selected"
          :key="item.targetId"
        >
          <button
            type="button"
            class="picker-chip"
            :aria-label="'移除 ' + item.label + ' ' + (item.remark ?? '')"
            @click="remove(item, index)"
          >
            {{ index + 1 }}. <bdi>{{ item.label }}</bdi>
            <bdi v-if="item.remark">（{{ item.remark }}）</bdi>
            <span aria-hidden="true"> ×</span>
          </button>
        </RecordItem>
      </RecordList>
    </div>
  </fieldset>
</template>
