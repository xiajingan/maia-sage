<script setup lang="ts">
import { computed } from "vue";
import type { Template } from "../../api/automation";
import { navigationWarning } from "./focus-pages";
import { sampleMessage, useSimulation } from "./use-simulation";
import AutomaticFollowup from "./AutomaticFollowup.vue";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateInfo from "./TemplateInfo.vue";
const props = defineProps<{ template: Template }>();
const followup = props.template.purpose === "customer_followup";
const {
  position,
  page,
  items,
  completed,
  actor,
  values,
  output,
  outcome,
  pending,
  completion,
  automaticInput,
  reports,
  awaitingReport,
  run,
  start,
  finish,
  invoke,
  retry,
  check,
} = useSimulation(props.template);
const customer = computed(() => (completed.value ? "周宁" : "林晓"));
const warning = navigationWarning(props.template);
const automatic = computed(
  () =>
    actor.value === "Celt" &&
    followup &&
    items.value.some((item) => item.id === completion),
);
function autoSubmit() {
  if (automaticInput) values.value.set(automaticInput, "【自动测试】示例跟进");
  if (completion) invoke(completion);
}
</script>
<template>
  <section class="asset-panel simulation">
    <div class="asset-panel">
      <h2>
        {{ template.name }} · {{ followup ? "已提交" : "已交接" }}
        {{ completed }} / 2
      </h2>
      <small>仅使用示例客户，不发送消息或写入真实记录。</small>
      <div class="actions">
        <button
          v-for="mode in ['本人', 'Celt', '失去权限']"
          :key="mode"
          :disabled="mode === 'Celt' && !!warning"
          :aria-pressed="actor === mode"
          @click="start(mode)"
        >
          {{ mode }}
        </button>
      </div>
      <small v-if="warning">{{ warning }}</small>
      <button @click="start('本人')">
        重新开始
      </button>
      <template v-if="completed < 2 && !awaitingReport">
        <strong aria-live="polite">模拟目标 {{ completed ? "B" : "A" }} · P{{ position + 1 }}</strong>
        <label v-if="actor !== '失去权限'">模拟操作结果
          <select v-model="outcome">
            <option value="success">成功</option>
            <option value="failed">失败</option>
            <option value="unknown">结果未知</option>
          </select>
        </label>
      </template>
      <p
        v-if="output"
        role="status"
      >
        {{ output }}
      </p>
      <button
        v-if="pending?.unknown"
        @click="check"
      >
        核对原请求
      </button>
      <button
        v-else-if="pending"
        @click="retry"
      >
        重试原操作
      </button>
      <p
        v-for="(report, i) in reports"
        :key="i"
      >
        模拟目标 {{ i ? "B" : "A" }} · 已交接 · 发送{{ report }}
      </p>
    </div>
    <p
      v-if="completed === 2"
      role="status"
    >
      暂无执行项
    </p>
    <div
      v-else-if="awaitingReport"
      class="asset-panel"
    >
      <p>等待 Celt 回报</p>
      <button
        v-for="v in ['已发出', '未发出', '未知']"
        :key="v"
        @click="finish(v)"
      >
        {{ v === "未知" ? "无发送回报" : v }}
      </button>
    </div>
    <TemplateDevice
      v-else
      :key="run + '/' + page?.id"
      :name="template.name"
    >
      <p v-if="actor === '失去权限'">
        请重新验证账号权限。
      </p>
      <AutomaticFollowup
        v-else-if="automatic"
        model-value="【自动测试】示例跟进"
        :items="items"
        :input="automaticInput"
        :completion="completion"
        :disabled="!!pending"
        @invoke="invoke"
        @submit="autoSubmit"
      >
        <template #contact="{ item, invoke: open }">
          <button
            class="mobile-target"
            :disabled="!!pending"
            @click="open()"
          >
            <strong>{{ customer }}</strong>{{ item.label }}
          </button>
        </template>
        <template #info="{ item }">
          <TemplateInfo
            :item="item"
            :value="item.field === 'customer' ? customer : undefined"
          />
        </template>
      </AutomaticFollowup>
      <TemplateFields
        v-else
        v-model="values"
        :items="items"
        :advance="page?.advance"
        :manual="followup"
        :completion="completion"
        :require-filled="template.requireFilled"
        :disabled="!!pending"
        @invoke="invoke"
        @edit="output = ''"
      >
        <template #info="{ item }">
          <TemplateInfo
            :item="item"
            :value="item.field === 'customer' ? customer : undefined"
          />
        </template>
        <template #contact="{ item, invoke: open }">
          <button
            class="mobile-target"
            :disabled="!!pending"
            @click="open()"
          >
            <strong>{{ customer }}</strong>{{ item.label }}
          </button>
        </template>
        <template #text="{ item }">
          <p class="mobile-label">
            {{ item.label }}
          </p>
          <p class="mobile-message">
            {{ item.source === "task.text" ? sampleMessage : item.content }}
          </p>
        </template>
      </TemplateFields>
    </TemplateDevice>
  </section>
</template>
<style scoped>
.simulation {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  gap: var(--space-5);
}
.simulation .actions {
  gap: var(--space-2);
}
.actions button {
  flex: 1;
  min-inline-size: max-content;
}
@media (max-width: 40rem) {
  .simulation {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }
  .simulation > .asset-panel {
    width: 100%;
  }
}
</style>
