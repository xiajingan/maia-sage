import { ref, watch, onScopeDispose } from "vue";
import {
  canUpgradeReferences,
  initialReleaseIssue,
  releaseMembers,
} from "./action-entries";
import { WorkFailure, type WorkApi } from "../../api/work-plugins";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { Action, Resource, Detail, Release, Flow } from "./action-flow";
type Member = Action | Resource;
type Session = Pick<
  ReturnType<typeof createSessionController>,
  "state" | "withAccess"
>;
type Command =
  "upgrade" | "publishAction" | "saveAction" | "saveResource" | "publish" | "discard" | "restore";
function replace<T extends { id: string }>(list: T[], item: T) {
  return list.some((r) => r.id === item.id)
    ? list.map((r) => (r.id === item.id ? item : r))
    : [...list, item];
}
export function useWorkPlugin(
  session: Session,
  api: Pick<WorkApi, "detail"> & Partial<WorkApi>,
  workspaceId: string,
  pluginId: string,
) {
  const page = useWorkspaceRead<Detail>(session, workspaceId);
  const validation = ref<WorkFailure["issues"]>([]);
  const submitting = ref(false),
    notice = ref(""),
    unknown = ref(false);
  let request: AbortController | undefined;
  let pending:
    | ((
        token: string,
        signal: AbortSignal,
      ) => Promise<Member | Detail | Release>)
    | undefined;
  function clear() {
    request?.abort();
    request = undefined;
    pending = undefined;
    submitting.value = false;
    unknown.value = false;
    validation.value = [];
    notice.value = "";
  }
  watch(() => session.state.session, clear, { flush: "sync" });
  onScopeDispose(clear);
  function refresh() {
    if (submitting.value || unknown.value) return;
    clear();
    return page.read((token, signal) =>
      api.detail(token, workspaceId, pluginId, signal),
    );
  }
  function submit(
    cmd: Command,
    member?: Member,
    definition?: Flow | Resource["definition"],
    version?: number,
    move?: Action["move"],
    targetAccessRevision?: string,
  ) {
    const detail = page.result.value;
    if (
      !detail?.canManage ||
      detail.source === "external" ||
      pending ||
      submitting.value ||
      session.state.session?.rootWorkspace.id !== workspaceId
    )
      return;
    const initial = pluginId === "default" && detail.publishedVersion === null;
    const upgrade = cmd === "upgrade";
    if (upgrade && (member || !canUpgradeReferences(detail))) return;
    if (upgrade || (cmd === "publish" && !member && initial)) {
      member = detail.actions.find(
        (item) =>
          item.definition.builtin ===
          (upgrade && [2, 3, 4].includes(detail.publishedVersion ?? 0) ? "bind" : "send"),
      );
      if (!member) return;
    }
    const base = {
      workspaceId,
      commandId: globalThis.crypto.randomUUID(),
      baseVersion: detail.publishedVersion,
      editRevision: member?.editRevision ?? 0,
      id: member?.id,
      ...(member && "userVersion" in member && member.userVersion && {userVersion:member.userVersion}),
    };
    if (cmd === "saveAction" && definition && "steps" in definition) {
      const save = api.saveAction;
      if (!save) return;
      const body = {
        ...base,
        ...(move
          ? { move: JSON.parse(JSON.stringify(move)) as Action["move"] }
          : {}),
        definition: JSON.parse(JSON.stringify(definition)) as Flow,
      };
      pending = (token, signal) => save(token, pluginId, body, signal);
    } else if (
      cmd === "saveResource" &&
      definition &&
      "content" in definition
    ) {
      const save = api.saveResource;
      if (!save) return;
      const body = {
        ...base,
        ...(move
          ? { move: JSON.parse(JSON.stringify(move)) as Action["move"] }
          : {}),
        definition: JSON.parse(
          JSON.stringify(definition),
        ) as Resource["definition"],
      };
      pending = (token, signal) => save(token, pluginId, body, signal);
    } else if (member) {
      const kind: Release["kind"] =
        "steps" in member.definition ? "action" : "resource";
      const body = { ...base, id: member.id, kind };
      if (cmd === "publishAction" && api.publishAction) {
        const publishAction=api.publishAction;
        const command={...body,...(detail.accessRevision && {accessRevision:detail.accessRevision})};
        pending=(token,signal)=>publishAction(token,pluginId,command,signal);
      } else if ((upgrade || cmd === "publish") && api.publish) {
        const command: Parameters<WorkApi["publish"]>[2] = { ...body };
        if (detail.accessRevision)
          command.accessRevision = detail.accessRevision;
        if (member.move) {
          if (!targetAccessRevision || !detail.accessRevision) {
            notice.value = "无法确认两边插件的使用范围，请重新读取后再发布。";
            return;
          }
          command.targetAccessRevision = targetAccessRevision;
        }
        if (initial || upgrade) {
          const issue = initial && initialReleaseIssue(detail);
          if (issue) {
            notice.value = issue;
            return;
          }
          if (!member.hasDraft) command.editRevision = 0;
          command.entryRevisions = (
            upgrade ? detail.actions : releaseMembers(detail)
          ).map((item) => ({
            id: item.id,
            editRevision: item.hasDraft ? item.editRevision : 0,
          }));
        }
        const publish = api.publish;
        pending = (token, signal) => publish(token, pluginId, command, signal);
      } else if (cmd === "restore" && version && api.restore) {
        const restore = api.restore;
        pending = (token, signal) =>
          restore(token, pluginId, { ...body, memberVersion: version }, signal);
      } else if (cmd === "discard") {
        const send = api[cmd];
        if (send)
          pending = (token, signal) => send(token, pluginId, body, signal);
      }
    }
    return reconcile();
  }
  async function reconcile() {
    const send = pending,
      detail = page.result.value;
    if (
      !send ||
      !detail ||
      submitting.value ||
      session.state.session?.rootWorkspace.id !== workspaceId
    )
      return;
    submitting.value = true;
    validation.value = [];
    notice.value = "";
    request = new globalThis.AbortController();
    const signal = request.signal;
    try {
      const response = await session.withAccess(signal, (token) =>
        send(token, signal),
      );
      if (signal.aborted) return;
      if (!response) throw new ApiFailure(0);
      pending = undefined;
      unknown.value = false;
      if ("actions" in response) page.result.value = response;
      else if ("versionLabel" in response) {
        notice.value =
          "已发布 " +
          response.versionLabel +
          (response.targetPluginId
            ? "，同时发布 " +
              response.targetPluginId +
              " v" +
              response.targetVersion +
              "。获准的终端将自动同步。"
            : "");
        await page.read((token, s) =>
          api.detail(token, workspaceId, pluginId, s),
        );
        if (signal.aborted) return;
      } else {
        page.result.value = {
          ...detail,
          hasDraft: response.hasDraft || [...detail.actions,...detail.resources].some(row=>row.id!==response.id && row.hasDraft),
          ...("steps" in response.definition
            ? { actions: replace(detail.actions, response as Action) }
            : { resources: replace(detail.resources, response as Resource) }),
        };
        notice.value = response.hasDraft
          ? "草稿已保存"
          : "userVersion" in response && response.userVersion
            ? "用户 v" + response.userVersion + " 已发布，确认工作插件发版后终端才会更新。"
            : "内容未变化。";
      }
      return response;
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (
        !failure ||
        failure.status === 0 ||
        failure.code === "RESULT_UNKNOWN" ||
        (failure.status >= 500 && failure.code !== "UNAVAILABLE")
      ) {
        unknown.value = true;
        notice.value = "提交结果待核实。请使用原请求核对。";
        return;
      }
      pending = undefined;
      unknown.value = false;
      if (failure.code === "UNAVAILABLE")
        notice.value = "服务暂不可用，本次提交未生效。可继续编辑，稍后再试。";
      else if ([401, 403, 404].includes(failure.status)) {
        page.clear();
        page.failure.value = "denied";
      } else if (failure.status === 409)
        notice.value = "版本或修订已变化。请保留输入，重新读取后核对。";
      else if (failure instanceof WorkFailure && failure.issues.length) {
        validation.value = failure.issues;
        notice.value = "提交未通过。请按检查结果修正后再试。";
      } else
        notice.value =
          "提交未通过，请检查字段和依赖。" +
          (failure instanceof WorkFailure ? failure.fields.join("、") : "");
    } finally {
      if (!signal.aborted) submitting.value = false;
    }
  }
  return {
    ...page,
    validation,
    refresh,
    submit,
    reconcile,
    unknown,
    notice,
    submitting,
  };
}
