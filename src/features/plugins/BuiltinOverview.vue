<script setup lang="ts">
import { computed, ref } from "vue";
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import {
  canUpgradeReferences,
  entryDependencies,
  releaseMembers,
  type inspectBuiltins,
  systemEntries,
} from "./action-entries";
import type { Detail } from "./action-flow";
import { sectionPath } from "./plugin-route";
import { useActionCheck } from "./action-check";
import ReadinessObservation from "./ReadinessObservation.vue";
import ActionReadinessResult from "./ActionReadinessResult.vue";
import "./work-table.css";

const upgrading = ref(false);
const props = defineProps<{
  plugin: Detail;
  api: WorkApi;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  inspection?: ReturnType<typeof inspectBuiltins>;
  canRelease: boolean;
  loading: boolean;
  locked: boolean;
}>();
const emit = defineEmits<{
  publish: [];
  upgrade: [];
  refresh: [];
  open: [event: globalThis.MouseEvent, path: string];
}>();
const rows = computed(() =>
  releaseMembers(props.plugin).map((item) => ({
    item,
    purpose: item.definition.builtin
      ? systemEntries[item.definition.builtin].purpose
      : "可编辑片段",
    dependencies: entryDependencies(props.plugin, item.definition),
    path: sectionPath(props.workspaceId, "actions", props.plugin.id, item.id),
  })),
);
const entries = computed(() =>
  rows.value.flatMap(({ item }) =>
    item.definition.builtin && item.version
      ? [
          {
            kind: item.definition.builtin,
            actionId: item.id,
            actionVersion: item.version,
          },
        ]
      : [],
  ),
);
const { busy, failure, result, expired, refresh } = useActionCheck(
  props.session,
  props.workspaceId,
  () => ({
    api: props.api,
    pluginId: props.plugin.id,
    pluginVersion: props.plugin.publishedVersion ?? 0,
    all: true,
    entries: entries.value,
  }),
);
</script>
<template>
  <section
    class="work-stack panel"
    aria-label="内置动作"
  >
    <div class="flow-bar">
      <h2>内置动作</h2>
      <button
        v-if="plugin.publishedVersion && entries.length"
        type="button"
        :disabled="locked || busy"
        @click="refresh"
      >
        {{ busy ? "核对中…" : "核对已发布版本" }}
      </button>
      <template v-if="!plugin.publishedVersion">
        <button
          type="button"
          :disabled="locked || loading"
          @click="emit('refresh')"
        >
          重新核对
        </button>
        <button
          type="button"
          class="primary"
          :disabled="!canRelease"
          @click="emit('publish')"
        >
          核对并发布整包
        </button>
      </template>
    </div>
    <p v-if="rows.some(({ item }) => item.definition.builtin === 'bind_login')">
      在终端列表点一次「绑定企微账号」。本人扫码后，终端会从「准备企微登录」自动进入「扫码后完成绑定」。两段分别记录执行结果。请到终端列表查看绑定和登录账号核验状态。
    </p>
    <section
      v-if="canUpgradeReferences(plugin)"
      aria-label="升级内置动作"
    >
      <p>
        <template v-if="plugin.publishedVersion === 17">
          升级到 default v18。更新五个内置动作和四个片段，保留「打开工作台应用」和「进入目标单聊」的当前版本。发送时读取本轮填入回执，按回车后截图检查输入区是否为空，不再统计同文消息。需要 Celt 0.3.69 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 16">
          只更新「发送企微消息」和「填入草稿」。会话和正文入口随任务派发准备，移除两处重复的准备步骤。仍须核对交接回执、目标会话和发送结果，并申请任务开始许可。需要 Celt 0.3.68 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 15">
          更新「发送企微消息」和「进入目标单聊」。侧栏已有本轮「打开会话」按钮时直接开聊，否则从工作台进入。填入前仍核对当前客户。需要 Celt 0.3.65 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 14">
          更新「发送企微消息」和「核对并提交」。侧栏确认填入后，只判断输入框是否非空，不再识别草稿正文。继续核对会话、同文消息和发送结果。需要 Celt 0.3.64 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 13">
          更新「发送企微消息」和「核对并提交」。分别核对会话、草稿和同文消息。草稿为空时只重读一次，不重复填入。建议先升级至 Celt 0.3.62。
        </template>
        <template v-else-if="plugin.publishedVersion === 12">
          更新「发送企微消息」「扫码后完成绑定」「打开工作台应用」「进入目标单聊」和「核对并提交」。本轮页面就绪时跳过刷新，定位后直接点击，输入前核对焦点。需要 Celt 0.3.61 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 11">
          更新「发送企微消息」「扫码后完成绑定」和「打开工作台应用」。点击搜索框后直接输入应用名称，不占用剪贴板。输入时核对焦点，随后定位唯一搜索结果。需要 Celt 0.3.60 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 10">
          更新「发送企微消息」「填入草稿」「打开工作台应用」和「扫码后完成绑定」。客户侧栏已显示任务页时跳过应用标签，填入前仍核对本次执行与当前客户。需要 Celt 0.3.59 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 9">
          更新「扫码后完成绑定」「发送企微消息」和「进入目标单聊」。绑定或再次核验时从任务页返回首页，发送时可在任务页继续。需要 Celt 0.3.58 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 6 || plugin.publishedVersion === 7 || plugin.publishedVersion === 8">
          同步更新「扫码后完成绑定」「发送企微消息」和共用片段「打开工作台应用」。标题与来源匹配时单击网页左上角，核对焦点后按一次 F5 刷新，否则搜索应用。仅在确认页面后继续。需要 Celt 0.3.58 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 5">
          只更新「发送企微消息」。已打开应用且能找到「查看当前任务」时直接进入，否则从工作台打开。绑定、退出、片段和资源保持原版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 4">
          只更新「扫码后完成绑定」。再次核验时等待企微认证返回，重试定位输入框。点击、写码和提交均不重试。其他动作、片段和资源保持原版本。建议使用 Celt 0.3.51 或更高版本。
        </template>
        <template v-else-if="plugin.publishedVersion === 3">
          本次只更新扫码后的绑定动作。核对绑定码并提交后动作结束，绑定结果与当前账号核验状态分别查看。
        </template>
        <template v-else-if="plugin.publishedVersion === 2">
          本次只更新绑定动作并增加「准备企微登录」。发送、退出和六个片段保持原版本。
        </template>
        <template v-else>
          新版将更新整包，增加六个可复用片段，并将绑定拆为两个动作。
        </template>
        <template v-if="(plugin.publishedVersion ?? 0) < 4">
          本人扫码后自动继续绑定。终端需升级至 Celt 0.3.58 或更高版本。
        </template>
      </p>
      <button
        v-if="!upgrading"
        type="button"
        :disabled="locked"
        @click="upgrading = true"
      >
        升级内置动作
      </button>
      <template v-else>
        <p>
          确认发布新版
          default？发布后立即生效，终端会自动同步。不会执行企微动作。
        </p>
        <button
          type="button"
          :disabled="locked"
          @click="upgrading = false"
        >
          取消
        </button>
        <button
          type="button"
          :disabled="locked"
          @click="
            upgrading = false;
            emit('upgrade');
          "
        >
          确认升级并发布整包
        </button>
      </template>
    </section>
    <template v-if="!plugin.publishedVersion">
      <p>
        首次发布会同时启用五个动作及其片段。可以直接采用参考定义，已保存的个人修改会随整包发布。
      </p>
      <p role="status">
        <template v-if="loading">
          正在核对操作与资源…
        </template>
        <template v-else-if="!inspection">
          暂时无法读取操作目录，请重新核对。
        </template>
        <template v-else-if="inspection.issue">
          {{ inspection.issue }}
        </template>
        <template v-else>
          已核对 {{ inspection.entries.length }} 个动作、{{
            inspection.pieces.length
          }}
          个片段、{{ inspection.resources }}
          份资源和
          {{ inspection.operations }}
          个操作。确认后将校验并签发，终端同步后可核对执行条件。
        </template>
      </p>
    </template>
    <p v-else>
      核对结果反映当前能否开始这一步。每台终端只列首个等待条件，处理后请重新核对。草稿发布后生效。
    </p>
    <ReadinessObservation
      :snapshot="result?.snapshot"
      :failure="failure"
      :expired="expired"
    />
    <table
      class="work-table"
      aria-label="内置动作及依赖"
    >
      <thead>
        <tr>
          <th scope="col">
            业务入口
          </th>
          <th scope="col">
            动作定义
          </th>
          <th scope="col">
            引用资源
          </th>
          <th
            v-if="plugin.publishedVersion"
            scope="col"
          >
            执行条件
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="{ item, purpose, dependencies, path } in rows"
          :key="item.id"
        >
          <td data-key="业务入口">
            {{ purpose }}
          </td>
          <td data-key="动作定义">
            <div>
              <a
                :href="path"
                @click="emit('open', $event, path)"
              >{{
                item.definition.name
              }}</a>
              <small>{{
                item.hasDraft
                  ? "我的草稿修订 " + item.editRevision
                  : item.version
                    ? "已发布 v" + item.version
                    : "参考定义"
              }}</small>
            </div>
          </td>
          <td data-key="引用资源">
            <details v-if="dependencies.pins.length">
              <summary>{{ dependencies.pins.length }} 份资源</summary>
              <ul>
                <li
                  v-for="pin in dependencies.pins"
                  :key="pin.key"
                >
                  {{ pin.name }}
                </li>
              </ul>
            </details>
            <span v-else-if="dependencies.complete">无需资源</span>
            <small v-if="!dependencies.complete">部分片段的引用资源需查看对应发布版本</small>
          </td>
          <td
            v-if="plugin.publishedVersion"
            data-key="执行条件"
          >
            <ActionReadinessResult
              v-if="item.version && result"
              :builtin="item.definition.builtin"
              :result="result.actions.get(item.id)!"
            />
            <small v-else>{{ item.version ? "待核对" : "尚未发布" }}</small>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
