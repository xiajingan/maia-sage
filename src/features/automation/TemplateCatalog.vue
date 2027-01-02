<script setup lang="ts">
import { computed, ref } from "vue";
import type { AutomationApi } from "../../api/automation";
import ListToolbar from "../../ui/ListToolbar.vue";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import { catalogNames } from "./route";

const props = defineProps<{
  kind: "component" | "api";
  catalog: Awaited<ReturnType<AutomationApi["operations"]>>;
  busy: boolean;
}>();
const emit = defineEmits<{ refresh: [] }>();
const search = ref("");
const title = computed(() => catalogNames[props.kind]);
const rows = computed(() => {
  const entries = props.kind === "component"
    ? props.catalog.components.map(item => ({
        key: item.type, name: item.name, scope: "企业微信",
        effect: item.description, parameters: item.outputs,
        actions: (props.catalog.componentActions??[]).filter(action=>action.componentType===item.type),
      }))
    : props.catalog.operations.map(item => ({
        key: item.id, name: item.name,
        scope: item.purpose === "account_binding" ? "账号绑定专用" : "客户跟进记录",
        modes: item.modes.map(mode => mode === "manual" ? "本人" : "终端").join("、"),
        effect: item.effect, parameters: item.inputs,
      }));
  const query = search.value.trim().toLowerCase();
  return entries.filter(item =>
    [item.name, item.scope, item.effect, ...item.parameters.map(p => p.name)]
      .join(" ").toLowerCase().includes(query),
  );
});
</script>

<template>
  <section
    class="panel"
    :aria-label="title"
  >
    <ListToolbar
      v-model="search"
      :label="title + '筛选'"
      :search-label="'搜索' + title"
      :count="rows.length + ' 项'"
    >
      <template #actions>
        <button
          :disabled="busy"
          @click="emit('refresh')"
        >
          刷新
        </button>
      </template>
    </ListToolbar>
    <RecordTable
      v-if="rows.length"
      :aria-label="title + '列表'"
      :columns="{
        identity: kind === 'component' ? '组件' : '接口',
        effect: kind === 'component' ? '用途' : '调用效果',
        fields: kind === 'component' ? '输出' : '输入参数',
      }"
      stacked
    >
      <RecordRow
        v-for="row in rows"
        :key="row.key"
      >
        <template #identity>
          {{ row.name }}
          <small>{{ row.scope }}<template v-if="'modes' in row"> · {{ row.modes }}</template></small>
        </template>
        <template #effect>
          {{ row.effect }}
          <template v-if="'actions' in row">
            <small
              v-for="action in row.actions"
              :key="action.action"
            >
              {{ action.name }} · {{ catalog.focusEvents?.filter(e=>action.events.includes(e.on)).map(e=>e.name).join("、") }}
            </small>
          </template>
        </template>
        <template #fields>
          <div
            v-for="field in row.parameters"
            :key="field.key"
          >
            {{ field.name }}
            <small>
              {{ field.type === "boolean" ? "布尔值" : "文本" }}
              <template v-if="'required' in field"> · {{ field.required ? "必填" : "选填" }}</template>
            </small>
          </div>
          <span v-if="!row.parameters.length">无</span>
        </template>
      </RecordRow>
    </RecordTable>
    <p v-else>
      {{ search.trim() ? "没有匹配的结果，请调整搜索。" : "当前空间暂无" + title + "。" }}
    </p>
  </section>
</template>
