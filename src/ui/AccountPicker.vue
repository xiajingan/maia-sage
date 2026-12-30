<script
  setup
  lang="ts"
  generic="T extends { accountId: string; label: string }"
>
import { computed, ref, useId } from "vue";
import CursorPagination from "./CursorPagination.vue";
import ListSearch from "./ListSearch.vue";
import RecordItem from "./RecordItem.vue";
import RecordList from "./RecordList.vue";
import "./picker.css";

const props = defineProps<{
  accounts: readonly T[];
  disabled?: boolean;
  busy?: boolean;
  failed?: boolean;
  hasFirst?: boolean;
  hasNext?: boolean;
}>();
defineEmits<{ first: []; next: []; retry: [] }>();
const selected = defineModel<string>({ required: true });
const name = useId();
const query = ref("");
const visible = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return new Set(
    props.accounts
      .filter((item) => item.label.toLocaleLowerCase().includes(needle))
      .map((item) => item.accountId),
  );
});
</script>

<template>
  <fieldset
    class="people-picker"
    :disabled="disabled"
  >
    <legend>执行账号</legend>
    <ListSearch
      v-if="accounts.length > 4 || hasNext || hasFirst || query"
      v-model="query"
      label="按本页终端名称筛选"
      autocomplete="off"
    />
    <RecordList
      v-if="accounts.length"
      class="picker-options"
      aria-label="执行账号列表"
    >
      <RecordItem
        v-for="account in accounts"
        v-show="
          visible.has(account.accountId) || selected === account.accountId
        "
        :key="account.accountId"
        :selected="selected === account.accountId"
      >
        <label class="picker-option">
          <input
            v-model="selected"
            type="radio"
            :name="name"
            :value="account.accountId"
          >
          <span class="picker-label"><slot :account="account">{{ account.label }}</slot></span>
          <small v-if="selected === account.accountId">已选</small>
        </label>
      </RecordItem>
    </RecordList>
    <p
      v-if="busy"
      role="status"
    >
      正在读取执行账号…
    </p>
    <p
      v-else-if="failed"
      role="alert"
    >
      暂时无法读取执行账号。
    </p>
    <p v-else-if="!accounts.length">
      暂无可用的执行账号，请先核对账号授权。
    </p>
    <p
      v-else-if="!visible.size"
      role="status"
    >
      没有匹配的终端，请更换关键词。
    </p>
    <button
      v-if="failed"
      type="button"
      :disabled="busy"
      @click="$emit('retry')"
    >
      重试读取账号
    </button>
    <CursorPagination
      :has-first="!!hasFirst"
      :has-next="!!hasNext"
      :busy="!!busy"
      first-label="返回账号首页"
      next-label="下一页账号"
      @first="$emit('first')"
      @next="$emit('next')"
    />
  </fieldset>
</template>
