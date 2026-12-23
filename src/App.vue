<script setup lang="ts">
import { clearNameReturn } from "./features/contacts/name-context";
import { defineAsyncComponent,ref, watch, onBeforeUnmount, computed, nextTick } from "vue";
import type { PluginAuthoringApi } from "./api/plugin-authoring";
import type { createSessionController } from "./auth/session";
import type {
  WecomApi,
  NameApi,
  TerminalBindingApi,
  FixedTaskApi,
  AccountReadinessApi,
  AccountResourceApi,
  TerminalAccessApi,
  WecomExitApi,
  PluginApi,
} from "./api/mud";
import WecomWorkspace from "./features/wecom/WecomWorkspace.vue";
import WecomInstanceWorkspace from "./features/wecom/WecomInstanceWorkspace.vue";
import ContactWorkspace from "./features/contacts/ContactWorkspace.vue";
import PersonalWorkspace from "./features/governance/PersonalWorkspace.vue";
import TerminalWorkspace from "./features/terminals/TerminalWorkspace.vue";
import AccountWorkspace from "./features/accounts/AccountWorkspace.vue";
import AccountReadinessWorkspace from "./features/terminals/AccountReadinessWorkspace.vue";
import FixedTaskWorkspace from "./features/tasks/FixedTaskWorkspace.vue";
import FixedTasksWorkspace from "./features/tasks/FixedTasksWorkspace.vue";
import { fixedTaskPath, fixedTasksPath } from "./features/tasks/fixed-task-read";
import type { ListPosition } from "./ui/pagination-focus";
import WorkDirectory from "./features/plugins/WorkDirectory.vue"
const WorkPluginDetail=defineAsyncComponent(()=>import("./features/plugins/WorkPluginDetail.vue"))
import PluginWorkspace from "./features/plugins/PluginWorkspace.vue";
import { sections,sectionPath,pluginArchivePath,pluginCatalogPath, pluginRoute, pluginVersionPath, type PluginAuthoringArea } from "./features/plugins/plugin-route";
import BrandMark from "./ui/BrandMark.vue";
import PageHeader from "./ui/PageHeader.vue";
const props = defineProps<{
  controller?: ReturnType<typeof createSessionController>;
  bootError?: boolean;
  api?: WecomApi & Partial<NameApi & TerminalBindingApi & FixedTaskApi & AccountReadinessApi & AccountResourceApi & TerminalAccessApi & WecomExitApi & PluginApi & PluginAuthoringApi>;
  wecomNamesEnabled?: boolean;
}>();
const path = ref(
  typeof globalThis.location === "undefined"
    ? "/"
    : globalThis.location.pathname,
);
const pluginsRoute = computed(() => pluginRoute(path.value));
const authoringApi = computed(() => {
  const { actions, resources, previewResource } = props.api ?? {};
  return actions && resources && previewResource ? { actions, resources, previewResource } : undefined;
});
const returningDefinition = ref<PluginAuthoringArea>();
const pluginApi = computed(() => props.api?.listPlugins ? {
  listPlugins: props.api.listPlugins,
  registerPlugin: props.api.registerPlugin,
  enablePluginVersion: props.api.enablePluginVersion,
} : undefined);
const appHome = computed(() => path.value === "/" || path.value === "/home");
const contactsRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/channel-app-instances\/([1-9]\d*)\/contacts$/.exec(
    path.value,
  ),
);
const installRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/wecom(?:\/install-operations\/([1-9]\d*))?$/.exec(
    path.value,
  ),
);
const wecomInstanceRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/wecom\/instances\/([1-9]\d*)$/.exec(path.value),
);
const fixedTaskRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/fixed-tasks\/([1-9]\d*)$/.exec(path.value),
);
const fixedTasksRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/fixed-tasks$/.exec(path.value),
);
const accountRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/accounts\/([1-9]\d*)\/readiness$/.exec(path.value),
);
const accountsRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/accounts$/.exec(path.value),
);
function signIn() {
  clearNameReturn();
  void props.controller?.signIn();
}
// History carries only the lookup key. Cursors and row identities belong to this live session.
const positions = new Map<string, ListPosition & { path: string }>();
const listEntry = ref<string>();
const returningList = computed(() => {
  const position = listEntry.value ? positions.get(listEntry.value) : undefined;
  return position?.path === path.value ? position : undefined;
});
const sourceOperation = computed(() => {
  const position = listEntry.value ? positions.get(listEntry.value) : undefined;
  return position?.itemId.startsWith("wecom-operation:") ? position : undefined;
});
const returningOperation = computed(() =>
  sourceOperation.value?.path === path.value ? sourceOperation.value.itemId : undefined,
);
function rememberList(position: ListPosition) {
  const key = listEntry.value && positions.get(listEntry.value)?.path === path.value
    ? listEntry.value : globalThis.crypto.randomUUID();
  positions.set(key, { path: path.value, ...position });
  globalThis.history.replaceState({ ...globalThis.history.state, sageListEntry: key }, "");
  return key;
}
function navigate(target: string, entry?: string) {
  path.value = target;
  listEntry.value = entry;
  if (typeof globalThis.history !== "undefined")
    globalThis.history.pushState(entry ? { sageListEntry: entry } : null, "", target);
}
function backToList(target: string) {
  if (listEntry.value && positions.get(listEntry.value)?.path === target)
    globalThis.history.back();
  else navigate(target);
}
const editor=ref<{ guard:(resume:()=>void)=>boolean }>()
function openWork(event:globalThis.MouseEvent,target:string,position:ListPosition) {
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
  event.preventDefault()
  navigate(target,rememberList(position))
}
const parentAction = computed(() => {
  const source = listEntry.value && positions.get(listEntry.value);
  if (!source || !source.itemId.startsWith("parent-action:")) return;
  const route = pluginRoute(source.path);
  const current = pluginsRoute.value;
  return route?.section === "actions" && route.pluginId === current?.pluginId &&
    route.workspaceId === current?.workspaceId ? route.member : undefined;
});
function openFragment(id: string) {
  const route = pluginsRoute.value;
  if (route?.section !== "actions" || !route.pluginId || !route.member || id === route.member) return;
  const target=sectionPath(route.workspaceId,"actions",route.pluginId,id);
  if (pluginRoute(target)?.member !== id) return;
  // Leave the caller's own return entry intact, including for nested fragments.
  const key = globalThis.crypto.randomUUID();
  positions.set(key, {path:path.value, itemId:"parent-action:" + route.member});
  navigate(target,key);
  void nextTick(focusMain);
}
function returnWork(){
  const route=pluginsRoute.value
  const source=listEntry.value?positions.get(listEntry.value):undefined
  backToList(source?.path??(route?.section?sectionPath(route.workspaceId,route.section):pluginsPath()))
}
function replaceWork(target:string){
  globalThis.history.replaceState(globalThis.history.state,"",target)
  path.value=target
}
function followWorkspace(event: globalThis.MouseEvent, target: string, operationId?: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  if (path.value === target) return;
  const proceed=()=>{
    const route=pluginsRoute.value
    if(!parentAction.value&&route?.member&&route.section&&target===sectionPath(route.workspaceId,route.section)){
      // The sidebar survives navigation. Release its focus for row restoration.
      globalThis.document.querySelector<globalThis.HTMLElement>(".workspace-nav a:focus")?.blur()
      returnWork()
      return
    }
    navigate(target, operationId ? rememberList({ itemId: operationId }) : undefined);
    if (!operationId) void nextTick(focusMain);
  }
  if(!editor.value?.guard(proceed))proceed()
}
function normalizeBusinessUrl() {
  if (
    (path.value === "/terminals" || contactsRoute.value ||
      installRoute.value ||
      wecomInstanceRoute.value || pluginsRoute.value ||
      fixedTaskRoute.value || fixedTasksRoute.value || accountRoute.value || accountsRoute.value) &&
    (globalThis.location.search || globalThis.location.hash)
  )
    globalThis.history.replaceState(globalThis.history.state, "", globalThis.location.pathname);
}
function onPopState() {
  if(path.value!==globalThis.location.pathname && editor.value?.guard(()=>globalThis.history.back())){
    globalThis.history.pushState(listEntry.value?{sageListEntry:listEntry.value}:null,"",path.value)
    return
  }
  const route = pluginsRoute.value;
  if (route?.area && route.item &&
    globalThis.location.pathname === pluginVersionPath(route.workspaceId, route.item.id, route.item.version))
    returningDefinition.value = route.area;
  else returningDefinition.value = undefined;
  listEntry.value = globalThis.history.state?.sageListEntry;
  path.value = globalThis.location.pathname;
  normalizeBusinessUrl();
}
function focusMain() {
  globalThis.document.getElementById("main")?.focus();
}
if (typeof globalThis.window !== "undefined") {
  globalThis.window.addEventListener("popstate", onPopState);
  globalThis.window.addEventListener("hashchange", onPopState);
  normalizeBusinessUrl();
}
onBeforeUnmount(() => {
  if (typeof globalThis.window !== "undefined")
    globalThis.window.removeEventListener("popstate", onPopState);
  if (typeof globalThis.window !== "undefined")
    globalThis.window.removeEventListener("hashchange", onPopState);
});
function pluginsPath() {
  const id = props.controller?.state.session?.rootWorkspace.id;
  return id ? pluginCatalogPath(id) : "/";
}
function openPluginVersion(item: { id: string; version: number }, event?: globalThis.MouseEvent) {
  if (event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey))
    return;
  event?.preventDefault();
  const route = pluginsRoute.value;
  if (!route) return;
  const target = pluginVersionPath(route.workspaceId, item.id, item.version);
  navigate(target, !route.item ? rememberList({ itemId: target }) : undefined);
}
function openPluginDefinitions(event: globalThis.MouseEvent, target: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  returningDefinition.value = undefined;
  navigate(target, listEntry.value);
  globalThis.history.replaceState({ ...globalThis.history.state, sagePluginParent: true }, "");
}
function backFromPlugin() {
  const route = pluginsRoute.value;
  if (!route?.area || !route.item) {
    backToList(sourceOperation.value?.path ?? (route?.item ? pluginArchivePath(route.workspaceId) : pluginsPath()));
    return;
  }
  if (globalThis.history.state?.sagePluginParent) globalThis.history.back();
  else {
    returningDefinition.value = route.area;
    navigate(pluginVersionPath(route.workspaceId, route.item.id, route.item.version), listEntry.value);
  }
}
function wecomPath() {
  return `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/wecom`;
}
function accountsPath() {
  return `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/accounts`;
}
function tasksPath() {
  const workspaceId = props.controller?.state.session?.rootWorkspace.id;
  return workspaceId ? fixedTasksPath(workspaceId) : "/";
}
function operationPath(id: string) {
  const target = `${wecomPath()}/install-operations/${id}`;
  if (path.value === target) return;
  path.value = target;
  if (typeof globalThis.history !== "undefined")
    globalThis.history.replaceState(null, "", target);
}
function contactsPath(instanceId: string) {
  const fromInstance = Boolean(wecomInstanceRoute.value);
  navigate(
    `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/channel-app-instances/${instanceId}/contacts`, fromInstance ? listEntry.value : undefined,
  );
  if (fromInstance) globalThis.history.replaceState({ ...globalThis.history.state, sageFromInstance: true }, "");
}
function instancePath(instanceId: string, position?: ListPosition) {
  if (contactsRoute.value && globalThis.history.state?.sageFromInstance) {
    globalThis.history.back();
    return;
  }
  const entry = position && rememberList(position);
  navigate(`${wecomPath()}/instances/${instanceId}`, entry);
}
function backToEnvironment() {
  const source = listEntry.value && positions.get(listEntry.value);
  backToList(source ? source.path : wecomPath());
}
function openFixedTask(taskId: string, cursor?: string, filters?: Omit<ListPosition, "cursor" | "itemId">) {
  const workspaceId = props.controller?.state.session?.rootWorkspace.id;
  if (workspaceId) navigate(fixedTaskPath(workspaceId, taskId),
    fixedTasksRoute.value ? rememberList({ itemId: taskId, cursor, ...filters }) : undefined);
}
function openAccount(accountId: string, cursor?: string, filters?: Omit<ListPosition, "cursor" | "itemId">) {
  const workspaceId = props.controller?.state.session?.rootWorkspace.id;
  if (workspaceId) navigate(`/workspaces/${workspaceId}/accounts/${accountId}/readiness`,
    accountsRoute.value ? rememberList({ itemId: accountId, cursor, ...filters }) : undefined);
}
const wecomRoute = computed(
  () => installRoute.value || wecomInstanceRoute.value,
);
watch(
  () => props.controller?.state.session,
  (value, previous) => {
    if (previous && value !== previous) {
      positions.clear();
      navigate("/");
    }
  },
  { flush: "sync" },
);
</script>
<template>
  <a
    href="#main"
    class="skip"
    @click.prevent="focusMain"
  >跳到主要内容</a>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-host">
        <BrandMark /><span>Sage 工作空间</span>
      </div>
      <div class="terminal-actions">
        <button
          v-if="controller?.state.canLogout"
          @click="
            clearNameReturn();
            controller.logout();
          "
        >
          退出登录
        </button>
        <span v-else>个人办公空间</span>
      </div>
    </div>
  </header>
  <div :class="{ 'workspace-layout': controller?.state.session && !bootError }">
    <aside
      v-if="controller?.state.session && !bootError"
      class="workspace-sidebar"
    >
      <div class="workspace-context">
        <small>当前工作空间</small>
        {{ controller.state.session.rootWorkspace.name }}
      </div>
      <nav
        class="workspace-nav"
        aria-label="工作空间"
      >
        <ul>
          <li>
            <a
              href="/"
              :aria-current="appHome ? 'page' : undefined"
              @click="followWorkspace($event, '/')"
            >空间概览</a>
          </li>
          <li>
            <a
              href="/terminals"
              :aria-current="path === '/terminals' ? 'page' : undefined"
              @click="followWorkspace($event, '/terminals')"
            >终端</a>
          </li>
          <li v-if="api?.listAccounts">
            <a
              :href="accountsPath()"
              :aria-current="accountsRoute ? 'page' : accountRoute ? 'location' : undefined"
              @click="followWorkspace($event, accountsPath())"
            >账号</a>
            <ul v-if="accountRoute">
              <li><span aria-current="page">账号状态</span></li>
            </ul>
          </li>
          <li v-if="api?.listFixedTasks">
            <a
              :href="tasksPath()"
              :aria-current="fixedTasksRoute ? 'page' : fixedTaskRoute ? 'location' : undefined"
              @click="followWorkspace($event, tasksPath())"
            >任务</a>
            <ul v-if="fixedTaskRoute">
              <li><span aria-current="page">任务详情</span></li>
            </ul>
          </li>
          <li v-if="pluginApi">
            <a
              :href="pluginsPath()"
              :aria-current="pluginsRoute?.section || pluginsRoute?.item || pluginsRoute?.pluginId || pluginsRoute?.legacy ? 'location' : pluginsRoute ? 'page' : undefined"
              @click="followWorkspace($event, pluginsPath())"
            >工作插件</a>
            <ul v-if="api?.work">
              <li
                v-for="(label,section) in sections"
                :key="section"
              >
                <a
                  :href="sectionPath(controller.state.session.rootWorkspace.id,section)"
                  :aria-current="pluginsRoute?.section===section?(pluginsRoute.member?'location':'page'):undefined"
                  @click="followWorkspace($event,sectionPath(controller.state.session.rootWorkspace.id,section))"
                >{{ label }}</a>
              </li>
            </ul>
            <ul v-if="pluginsRoute?.item">
              <li><span aria-current="page">{{ pluginsRoute.area === "actions" ? "Action 管理" : pluginsRoute.area === "resources" ? "Resource 管理" : "版本详情" }}</span></li>
            </ul>
          </li>
          <li v-if="api">
            <a
              :href="wecomPath()"
              :aria-current="installRoute && !installRoute[2] ? 'page' : wecomRoute || contactsRoute ? 'location' : undefined"
              @click="followWorkspace($event, wecomPath())"
            >工作环境</a>
            <ul v-if="contactsRoute || wecomInstanceRoute || installRoute?.[2]">
              <li v-if="contactsRoute">
                <a
                  :href="wecomPath() + '/instances/' + contactsRoute[2]"
                  @click="followWorkspace($event, wecomPath() + '/instances/' + contactsRoute[2])"
                >企业实例</a>
                <ul><li><span aria-current="page">内部联系人</span></li></ul>
              </li>
              <li v-else>
                <span aria-current="page">{{ wecomInstanceRoute ? "企业实例" : "本次接入" }}</span>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
    </aside>
    <main
      id="main"
      tabindex="-1"
    >
      <section
        v-if="bootError"
        class="panel landing"
        role="alert"
      >
        <PageHeader title="暂时无法打开 Maia" />
        <p>运行配置缺失或无效，请联系管理员核对后重新打开。</p>
      </section>
      <template v-else-if="controller">
        <ContactWorkspace
          v-if="contactsRoute && api && controller.state.session"
          :key="path"
          :wecom-names-enabled="wecomNamesEnabled"
          :api="api"
          :session="controller"
          :workspace-id="contactsRoute[1]!"
          :instance-id="contactsRoute[2]!"
          @back="instancePath(contactsRoute[2]!)"
        />
        <WecomInstanceWorkspace
          v-else-if="wecomInstanceRoute && api && controller.state.session"
          :key="path"
          :api="api"
          :session="controller"
          :workspace-id="wecomInstanceRoute[1]!"
          :instance-id="wecomInstanceRoute[2]!"
          :return-operation-id="returningOperation"
          @contacts="contactsPath(wecomInstanceRoute[2]!)"
          @terminals="followWorkspace($event, '/terminals')"
          @back="backToEnvironment"
          @plugin-source="followWorkspace"
        />
        <WecomWorkspace
          v-else-if="installRoute && api && controller.state.session"
          :key="installRoute[1]"
          :api="api"
          :session="controller"
          :workspace-id="installRoute[1]!"
          :operation-id="installRoute[2]"
          :return-position="returningOperation ? undefined : returningList"
          :return-operation-id="returningOperation"
          @operation="operationPath"
          @contacts="contactsPath"
          @terminals="followWorkspace($event, '/terminals')"
          @instance="instancePath"
          @plugin-source="followWorkspace"
        />
        <WorkPluginDetail
          v-else-if="pluginsRoute?.pluginId && api?.work && controller.state.session"
          ref="editor"
          :key="[pluginsRoute.workspaceId, pluginsRoute.pluginId, pluginsRoute.section, listEntry].join('/')"
          :parent-action="parentAction"
          :section="pluginsRoute.section"
          :member="pluginsRoute.member"
          :api="api.work"
          :session="controller"
          :workspace-id="pluginsRoute.workspaceId"
          :plugin-id="pluginsRoute.pluginId"
          :get-task="api.getFixedTask"
          :list-tasks="api.listFixedTasks"
          @fragment="openFragment"
          @back="returnWork"
          @replace="replaceWork"
          @open="followWorkspace"
        />
        <WorkDirectory
          v-else-if="pluginsRoute && !pluginsRoute.legacy && !pluginsRoute.item && api?.work && controller.state.session"
          :key="path"
          :api="api.work"
          :session="controller"
          :workspace-id="pluginsRoute.workspaceId"
          :position="returningList"
          :instance-id="pluginsRoute.instanceId"
          :section="pluginsRoute.section"
          :filter="pluginsRoute.filter"
          :list-tasks="api.listFixedTasks"
          :get-task="api.getFixedTask"
          @open="openWork"
        />
        <PluginWorkspace
          v-else-if="pluginsRoute && pluginApi && controller.state.session"
          :key="path"
          :api="pluginApi"
          :session="controller"
          :workspace-id="pluginsRoute.workspaceId"
          :selected="pluginsRoute.item"
          :focus-detail="!!listEntry && positions.has(listEntry)"
          :area="pluginsRoute.area"
          :authoring-api="authoringApi"
          :returning-definition="returningDefinition"
          :from-work-environment="Boolean(sourceOperation)"
          :return-position="returningList"
          @open="(event, item) => openPluginVersion(item, event)"
          @registered="openPluginVersion"
          @open-definitions="openPluginDefinitions"
          @back="backFromPlugin"
        />
        <TerminalWorkspace
          v-else-if="path === '/terminals' && controller.state.session"
          :controller="controller"
          :api="api"
          :wecom-names-enabled="wecomNamesEnabled"
          @open-task="openFixedTask"
          @open-account="openAccount"
        />
        <FixedTaskWorkspace
          v-else-if="
            fixedTaskRoute && api?.getFixedTask && controller.state.session
          "
          :key="path"
          :controller="controller"
          :get-task="api.getFixedTask"
          :retry-task="api.retryFixedTask"
          :workspace-id="fixedTaskRoute[1]!"
          :task-id="fixedTaskRoute[2]!"
          :object-name="listEntry && positions.get(listEntry)?.itemId === fixedTaskRoute[2] ? positions.get(listEntry)?.objectName : undefined"
          :back-label="api.listFixedTasks ? '返回任务列表' : '返回终端'"
          @back="backToList(api.listFixedTasks ? tasksPath() : '/terminals')"
        />
        <FixedTasksWorkspace
          v-else-if="fixedTasksRoute && api?.listFixedTasks && controller.state.session"
          :key="path"
          :controller="controller"
          :workspace-id="fixedTasksRoute[1]!"
          :return-position="returningList"
          :list-tasks="api.listFixedTasks"
          :get-options="api.getFixedTaskOptions"
          :publish-task="api.publishFixedTask"
          :search-recipients="api.searchWecomRecipients"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          @open-task="openFixedTask"
        />
        <AccountWorkspace
          v-else-if="accountsRoute && api?.listAccounts && controller.state.session"
          :key="path"
          :controller="controller"
          :workspace-id="accountsRoute[1]!"
          :return-position="returningList"
          :list-accounts="api.listAccounts"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          @terminals="navigate('/terminals')"
          @open-account="openAccount"
        />
        <AccountReadinessWorkspace
          v-else-if="accountRoute && api?.getAccountReadiness && controller.state.session"
          :key="path"
          :controller="controller"
          :get-account="api.getAccountReadiness"
          :workspace-id="accountRoute[1]!"
          :account-id="accountRoute[2]!"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          :accounts-available="typeof api.listAccounts === 'function'"
          @back="backToList(api.listAccounts ? accountsPath() : '/terminals')"
        />
        <PersonalWorkspace
          v-else-if="
            controller.state.session || controller.state.phase === 'loading'
          "
          :state="controller.state"
          @reload="controller.load()"
        />
        <section
          v-else
          class="panel landing"
          :aria-busy="
            ['authenticating', 'logout-pending'].includes(controller.state.phase)
          "
        >
          <template v-if="controller.state.phase === 'authenticating'">
            <PageHeader title="正在连接你的工作空间" />
            <p role="status">
              正在安全验证登录身份…
            </p>
          </template>
          <template v-else-if="controller.state.phase === 'logout-pending'">
            <PageHeader title="本机已退出" />
            <p role="status">
              正在核实原会话已撤销…
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                重新登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'logout-unknown'">
            <PageHeader title="本机已退出" />
            <p role="status">
              {{ controller.state.message }}
            </p>
            <div class="actions">
              <button
                class="primary"
                @click="controller.retryLogout()"
              >
                重试核实退出
              </button><button @click="signIn">
                重新登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'forbidden'">
            <PageHeader title="无法访问此工作空间" />
            <p role="alert">
              {{ controller.state.message }}
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                使用其他账号登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'error'">
            <PageHeader title="暂时无法进入工作空间" />
            <p role="alert">
              {{ controller.state.message }}
            </p>
            <p
              v-if="controller.state.requestId"
              class="muted"
            >
              关联编号：{{ controller.state.requestId }}
            </p>
            <div class="actions">
              <button
                v-if="controller.state.canReload"
                class="primary"
                @click="controller.load()"
              >
                重试读取
              </button><button @click="signIn">
                重新登录
              </button>
            </div>
          </template>
          <template v-else>
            <PageHeader title="你的个人工作空间" />
            <p>登录后直接进入自己的空间，你是这里的唯一管理者。</p>
            <p
              v-if="controller.state.message"
              role="status"
            >
              {{ controller.state.message }}
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                登录或注册
              </button>
            </div>
            <p class="muted">
              账号与密码将在 Maia 认证页面填写。
            </p>
          </template>
        </section>
        <p
          v-if="
            controller.state.requestId &&
              ['forbidden', 'signed-out'].includes(controller.state.phase)
          "
          class="footnote"
        >
          关联编号：{{ controller.state.requestId }}
        </p>
      </template>
    </main>
  </div>
</template>
