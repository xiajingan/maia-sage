# Sage 组件库

通过 [index.ts](index.ts) 导入。新增界面先查[组件清单](../../docs/tech/workspace-ui.md#共享组件与调用位置)，保持统一的 token 与语义化控件。业务请求、权限、路由和数据清理留在调用页面。

## 详情与状态

```vue
<script setup lang="ts">
import { InfoCard, DetailGroup, StatusText } from "../../ui";
</script>

<template>
  <InfoCard title="智能待办应用" eyebrow="企业微信" icon="application">
    <template #status><StatusText tone="success" label="已安装" /></template>
    <DetailGroup title="授权信息" facts>
      <div><dt>企业</dt><dd>青禾科技</dd></div>
    </DetailGroup>
  </InfoCard>
</template>
```

行内使用 compact。需要弹窗时，DetailDialog 提供相同的页头与关闭行为。RecordRow 的 preview 插槽可放置 RecordPreview，模板插槽同时用于缩略图和弹窗。只传入当前有权限查看的本地资源内容。

## 选择与编辑

```vue
<ChoiceList title="可用操作" icon="settings" :items="items" @select="choose" />
<InlineName v-model="name" label="动作名称" fallback="未命名动作" :limit="128" />
```

候选为 id、title 和可选 description、detail、disabled。InlineName 的只读态不创建输入框。InspectorDrawer 用于有主页面上下文的检查器，调用方负责关闭后恢复焦点。真实用法见[动作画布](../features/actions/ActionFlowEditor.vue)和[选择步骤](../features/actions/StepPicker.vue)。

[AccountPicker](AccountPicker.vue) 用 `v-model` 单选账号，传入 `accounts`（accountId、label），可用默认插槽补充企微姓名。筛选仅匹配本页终端名，当前选择保留可见。调用方传入跨页已选项并响应 first、next 和 retry。

[CustomerPicker](CustomerPicker.vue) 用 `v-model` 保存按选择顺序排列的客户，`v-model:query` 保存关键词。传入 customers（targetId、label、可选 remark）、limit、分页与读取状态。调用方处理 search、first、next 和 retry，切换账号或失权时清除原选择。两种选择器不发请求，业务用法见[创建任务](../features/tasks/CreateExecutionTask.vue)和[客户查询](../features/tasks/WecomRecipientPicker.vue)。

[Dialog](Dialog.vue) 封装 PrimeVue 弹窗，传入 header 作为可访问名称和初始焦点，保留 Tab、Esc 与焦点返回。编辑场景有明确的初始输入框时传入 focus-input 并为输入框设置 autofocus。原生详情弹窗与添加终端共用 [DialogTitle](DialogTitle.vue)，初始焦点同样落在标题。

运行 `pnpm test`、`pnpm check:automation-browser`、`pnpm check:terminal-browser` 与 `pnpm check:wecom-browser` 核对共享组件示例和业务组合。
