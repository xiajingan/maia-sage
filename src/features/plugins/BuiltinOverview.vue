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
    <section
      v-if="canUpgradeReferences(plugin)"
      aria-label="升级内置动作"
    >
      <p>
        新版将同时更新发送、绑定、退出预览和确认退出，增加六个可复用片段。仅支持未修改的旧参考整包。已授权终端需
        Celt 0.3.44 或更高版本。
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
        首次发布会同时启用四个动作及其片段。可以直接采用参考定义，已保存的个人修改会随整包发布。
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
