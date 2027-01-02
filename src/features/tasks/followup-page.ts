import { computed, ref, shallowRef } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import type { ApplyAnchor } from "./task-anchors";
import { advance, applyCarried, currentPage, nextPage, trigger } from "./page-focus";
import { TaskSdkFailure } from "./task-host";
import { ApiFailure } from "../../auth/session";
type View = Awaited<ReturnType<TaskExecutionApi["getWecomTaskExecution"]>>;
type Form = NonNullable<View["currentForm"]>;
type Invoke = TaskExecutionApi["invokeTemplateOperation"];
type Command = Parameters<Invoke>[0];
type Fields = Map<string, string | boolean>;
type HostCheck = (
  signature: NonNullable<View["hostConfig"]>,
  signal: AbortSignal,
  recipient: string,
) => Promise<string>;

export function sameForm(a: Form, b: Form) {
  return (
    a.mode === b.mode &&
    a.taskId === b.taskId &&
    a.executionId === b.executionId &&
    a.recipientRef === b.recipientRef
  );
}
function restore(form: Form): Fields {
  if (form.mode === "automatic") return new Map();
  return new Map(
    Object.entries(form.values).map(([id, v]) => [
      id,
      "value" in v ? v.value : v.checked,
    ]),
  );
}
// Only the frozen outputs go over the wire. An unchecked control still has a value.
function collect(form: Form, buttonId: string, fields: Fields) {
  const button = form.buttons.find((b) => b.button === buttonId);
  const automatic = form.mode === "automatic";
  if (!button || (automatic && !button.completes)) return;
  if (automatic && form.components.some(item => item.required && !button.sources.includes(item.id + ".value"))) return;
  const values: Command["values"] = Object.create(null);
  for (const source of button.sources) {
    const dot = source.lastIndexOf(".");
    const id = source.slice(0, dot);
    const entry = fields.get(id);
    const item = form.components.find((c) => c.id === id);
    if (source.slice(dot) === ".value" && item?.type === "input") {
      const value = entry ?? "";
      if (
        typeof value !== "string" ||
        (button.completes && !value.trim()) ||
        (automatic && !value.startsWith("【自动测试】")) ||
        Array.from(value).length > 2000
      )
        return;
      values[id] = { value };
    } else if (source.slice(dot) === ".checked" && item?.type === "checkbox") {
      values[id] = { checked: !automatic && entry === true };
    } else return;
  }
  return values;
}

export function followupPage(
  context: string,
  invoke: Invoke | undefined,
  adapter: { inspect?: HostCheck; apply: ApplyAnchor; sidebar?: boolean },
  refresh: () => void,
  deny: () => void,
  confirmInteraction?: TaskExecutionApi["confirmComponentInteraction"],
) {
  const form = shallowRef<Form>();
  const fields = ref<Fields>(new Map());
  const busy = ref(false);
  const conflict = ref(false);
  const message = ref("");
  const pending = shallowRef<Command>();
  const paused = ref(false);
  const retry = shallowRef<{id:string; run:()=>Promise<void>}>();
  const forward = (view:Form, id:string, signal:AbortSignal) =>
    advance(context,confirmInteraction,view,id,fields.value,signal);
  const done = ref(false);
  const locked = computed(
    () =>
      paused.value ||
      busy.value ||
      !form.value?.enabled ||
      !!pending.value ||
      conflict.value ||
      done.value,
  );
  const completion = computed(
    () => form.value?.buttons.find((b) => b.completes)?.button,
  );
  const automaticInput = computed(() =>
    form.value?.buttons
      .find((b) => b.completes)
      ?.sources.find((source) => source.endsWith(".value"))
      ?.slice(0, -6),
  );
  const automaticNotes = computed({
    get: () => String(fields.value.get(automaticInput.value ?? "") ?? ""),
    set: (value: string) => {
      if (!automaticInput.value || locked.value) return;
      fields.value.set(automaticInput.value, value);
      edit();
    },
  });
  const signature = shallowRef<View["hostConfig"]>();
  async function sameSidebar(signal: AbortSignal) {
    const current = form.value;
    const config = signature.value;
    if (!current || !config || config.expiresAt <= Date.now() || !adapter.inspect) return false;
    try {
      return await adapter.inspect(config, signal, current.recipientRef) === "sidebar";
    } catch {
      return false;
    }
  }
  const chatBusy = ref(false);
  let write: AbortController | undefined;
  let dirty = false;
  // The proof is scoped to the original view revision. Never replay another
  // revision's CSRF header when the server asks us to reconcile the same call.
  let pendingToken: string | undefined;
  function forgetRequest() {
    pending.value = undefined;
    pendingToken = undefined;
  }

  function clear() {
    write?.abort();
    write = undefined;
    signature.value = undefined;
    chatBusy.value = false;
    form.value = undefined;
    retry.value = undefined;
    fields.value.clear();
    dirty = false;
    conflict.value = false;
    done.value = false;
    busy.value = false;
    forgetRequest();
    message.value = "";
  }
  function receive(next: Form, hostConfig?: View["hostConfig"]) {
    paused.value = false;
    const previous = form.value;
    if(previous?.focusPages && sameForm(previous,next)) {
      const index = (v:Form) => v.focusPages?.findIndex(p=>p.id===v.focusPageId) ?? -1;
      if(index(next) < index(previous) || next.viewRevision < previous.viewRevision) return;
      if (index(next)>index(previous)) {
        if (retry.value && !trigger(previous,retry.value.id)) retry.value=undefined;
        // Only committed values and declared references cross page boundaries.
        // A newer save from the other document is authoritative on this page.
        if (!busy.value && !pending.value) {
          dirty = false;
          conflict.value = false;
          fields.value = restore(next);
        }
      }
    }
    // A stale read of a submitted item must never restore its fields or grants.
    if (previous && done.value && sameForm(previous, next)) return;
    // A contact-only view is disabled for form writes. Polling it while
    // the SDK is opening a chat must not abort that same navigation.
    if (
      previous && navigation.value && chatBusy.value &&
      !next.enabled && next.waitingReason === "wrong_host" &&
      sameForm(previous, next) && next.viewRevision === previous.viewRevision &&
      hostConfig && hostConfig.expiresAt > Date.now() &&
      hostConfig.corpId === signature.value?.corpId &&
      hostConfig.agentId === signature.value?.agentId &&
      next.components.some(item => item.type === "contact" && item.id === contact.value?.id)
    ) {
      signature.value = hostConfig;
      form.value = next;
      return;
    }
    if (
      previous?.enabled &&
      sameForm(previous, next) &&
      !next.enabled &&
      ["pending", "review", "occupied"].includes(next.waitingReason ?? "")
    ) {
      // A locked item returns no record and revision zero. Hide the editor
      // without discarding a local edit or an invocation awaiting its receipt.
      paused.value = true;
      return;
    }
    if (
      !previous ||
      !sameForm(previous, next) ||
      !next.enabled ||
      !previous.enabled
    ) {
      clear();
      if (next.enabled) fields.value = restore(next);
    } else if (previous.recordRevision > next.recordRevision) {
      return;
    } else if (previous.recordRevision !== next.recordRevision) {
      if (dirty || pending.value) {
        conflict.value = true;
        forgetRequest();
        message.value = "记录已更新，请核对后继续。";
      } else fields.value = restore(next);
    }
    applyCarried(next,fields.value);
    signature.value = hostConfig;
    form.value = next;
  }
  function resolve(keep: boolean) {
    if (!conflict.value || !form.value || busy.value) return;
    if (!keep) fields.value = restore(form.value);
    applyCarried(form.value,fields.value);
    dirty = keep;
    conflict.value = false;
    message.value = keep
      ? "已保留本页编辑，下次保存将更新最新记录。"
      : "已加载最新草稿。";
  }
  function edit() {
    dirty = true;
    message.value = "";
  }
  // These helpers never call the send-task handoff or complete a form.
  const contact = computed(() => form.value?.components.find(c => c.type === "contact"));
  const navigation = computed(() => !!contact.value && !!signature.value &&
    (form.value?.focusPages
      ? form.value.enabled && !!currentPage(form.value)?.componentIds.includes(contact.value.id)
      : form.value?.waitingReason === "wrong_host" && !form.value.enabled));
  function guidance(id: string) {
    const current = form.value;
    const item = current?.components.find((c) => c.id === id);
    if (!current || !item || (current.mode !== "manual" && item.type !== "contact"))
      return "此项仅供本人填写时使用。";
    if (item.type === "contact" && !navigation.value)
      return "当前无法打开会话。";
    if (item.type === "text" || item.action === "fill") {
      if (!chatContent(current,item)?.trim()) return "此模板缺少聊天内容。";
      if (!adapter.sidebar) return "在当前客户的聊天侧栏中可填入。";
    } else if (item.type !== "contact") return "此组件不支持打开会话。";
    if (!signature.value || signature.value.expiresAt <= Date.now())
      return "暂时无法使用企微能力，请刷新后再试。";
    return "";
  }
  function chatContent(current:Form, item:Form["components"][number]){
    if(item.action!=="fill") return item.content;
    return current.components.find(c=>c.type==="text" && item.source===c.id+".content")?.content;
  }
  async function activate(id:string) {
    const current=form.value;
    const item=current?.components.find(c=>c.id===id);
    if(!current || !item || locked.value || !currentPage(current)?.componentIds.includes(id)) return;
    if(item.type==="contact" || item.action==="fill") return useChat(id);
    if(item.action==="invoke") return submit(id);
    if(!trigger(current,id)) return;
    busy.value=true;
    const request=new AbortController();
    write=request;
    try {
      await forward(current,id,request.signal);
      message.value="";
    } catch(error) {
      if(error instanceof ApiFailure && [401,403].includes(error.status)) return deny();
      if(!request.signal.aborted) message.value="无法切换页面，正在核对当前任务。";
    } finally {
      if(write===request){write=undefined;busy.value=false;refresh();}
    }
  }
  async function useChat(id: string, original?: Form, signed?: View["hostConfig"]):Promise<void> {
    const current = original ?? form.value;
    const config = signed ?? signature.value;
    const item = current?.components.find((c) => c.id === id);
    const navigating = item?.type === "contact" && navigation.value;
    if (!current || !config || !item || (navigating ? busy.value || paused.value : locked.value) || (!original && guidance(id))) return;
    if(original && (!form.value || !sameForm(current,form.value))) return;
    const draft = item.type === "text" || item.action === "fill";
    const on=trigger(current,id);
    let moved=!!original;
    retry.value=undefined;
    const request = new AbortController();
    write = request;
    busy.value = true;
    chatBusy.value = true;
    message.value = "";
    let dispatched = false;
    try {
      if(!original && on==="click") {
        await forward(current,id,request.signal);
        moved=true;
        refresh();
      }
      await adapter.apply(
        {
          ...config,
          recipientKind: "external",
          recipientRef: current.recipientRef,
        },
        request.signal,
        draft ? "sidebar_draft" : "open_chat",
        draft ? (chatContent(current,item) ?? "") : "",
        () => {
          request.signal.throwIfAborted();
          const latest = form.value;
          if (
            dispatched ||
            paused.value ||
            conflict.value ||
            !latest || (!latest.enabled && !(navigating && navigation.value)) ||
            !sameForm(current, latest) ||
            latest.viewRevision !== current.viewRevision
          )
            throw new TaskSdkFailure("当前任务已变化，请核对后再试。");
          dispatched = true;
        },
      );
      if(dispatched && !request.signal.aborted && on==="success" && form.value &&
          sameForm(form.value,current) && form.value.focusPageId===current.focusPageId) {
        await forward(current,id,request.signal);
        if(!request.signal.aborted) refresh();
      }
      if (dispatched && !request.signal.aborted && navigating && current.interactionToken) {
        const latest = form.value;
        if (!latest || !sameForm(current, latest) || current.viewRevision !== latest.viewRevision ||
            latest.interactionToken !== current.interactionToken) return;
        if (!confirmInteraction) throw new TaskSdkFailure("无法确认本次交互。");
        await confirmInteraction({
          context, executionId: current.executionId, viewRevision: current.viewRevision,
          componentId: item.id, result: "contact.opened",
        }, current.interactionToken, request.signal);
        if (!request.signal.aborted) refresh();
      }
      if (dispatched && !request.signal.aborted)
        message.value = draft
          ? "已填入聊天框，请自行确认发送。"
          : "已打开客户会话。";
    } catch (error) {
      if (request.signal.aborted) return;
      if(error instanceof ApiFailure && [401,403].includes(error.status)) return deny();
      const failed = error instanceof TaskSdkFailure && error.definite;
      if(moved && (!dispatched || failed)) retry.value={id,run:()=>useChat(id,current,config)};
      message.value = dispatched && !failed
        ? "操作结果待核对，请先查看聊天窗口。"
        : error instanceof TaskSdkFailure
          ? error.message
          : "企微暂时不可用，请稍后再试。";
      if (adapter.sidebar && !dispatched && !current.focusPages) {
        paused.value = true;
        refresh();
      }
    } finally {
      if (write === request) {
        write = undefined;
        chatBusy.value = false;
        busy.value = false;
      }
    }
  }
  async function submit(buttonId: string, recover = false, original?:Form):Promise<void> {
    const current = original ?? form.value;
    if (original && (!form.value || !sameForm(original,form.value))) return;
    if (
      !current?.enabled ||
      !invoke ||
      paused.value ||
      busy.value ||
      done.value ||
      conflict.value ||
      recover !== !!pending.value
    )
      return;
    const values =
      pending.value?.values ?? collect(current, buttonId, fields.value);
    if (!values) {
      message.value = "请填写 1 至 2000 字的跟进内容。";
      return;
    }
    const body: Command = pending.value ?? {
      context,
      executionId: current.executionId,
      viewRevision: current.viewRevision,
      recordRevision: current.recordRevision,
      buttonId,
      requestId: globalThis.crypto.randomUUID(),
      values,
      ...(adapter.sidebar && { sidebarRecipient: current.recipientRef }),
    };
    busy.value = true;
    const request = new AbortController();
    write = request;
    const { signal } = request;
    let sent = false;
    let moved=!!original;
    retry.value=undefined;
    try {
      if (!recover && !original && trigger(current,buttonId)==="click") {
        await forward(current,buttonId,signal);
        moved=true;
        refresh();
      }
      if (adapter.sidebar && !current.focusPages) {
        const host =
          signature.value &&
          (await adapter.inspect?.(
            signature.value,
            signal,
            current.recipientRef,
          ));
        if (signal.aborted || paused.value) return;
        if (host !== "sidebar") {
          clear();
          return;
        }
      }
      if (
        signal.aborted ||
        paused.value ||
        !form.value ||
        conflict.value ||
        !sameForm(current, form.value)
      )
        return;
      sent = true;
      const result = await invoke(
        body,
        pendingToken ?? current.csrfToken,
        signal,
      );
      if (signal.aborted || !form.value || !sameForm(current, form.value))
        return;
      const expected = current.buttons.find(b => b.button === body.buttonId)?.completes;
      if (expected === undefined || result.receipt !== (expected ? "followup.submitted" : "followup.saved"))
        throw new Error("unexpected business receipt");
      forgetRequest();
      if (form.value.recordRevision > result.recordRevision) return;
      dirty = false;
      conflict.value = false;
      if (expected) {
        if(current.focusPages) form.value=nextPage(current,buttonId);
        done.value = true;
        fields.value.clear();
        message.value = "";
      } else {
        form.value = {
          ...form.value,
          values,
          recordRevision: result.recordRevision,
        };
        message.value = "草稿已保存，仍在当前客户。";
      }
    } catch (error) {
      if (signal.aborted) return;
      const status = error instanceof ApiFailure ? error.status : 0;
      if ([401, 403].includes(status)) return deny();
      if ([404, 410].includes(status) || !sent) {
        clear();
        return;
      }
      if (status === 409) {
        forgetRequest();
        conflict.value = true;
        message.value =
          current.mode === "automatic"
            ? "自动提交已暂停，请核对任务结果。"
            : "当前记录或任务已变化，请核对最新内容。";
      } else if (status === 400 || status === 422) {
        forgetRequest();
        if(moved) retry.value={id:buttonId,run:()=>submit(buttonId,false,current)};
        message.value = "跟进内容未通过检查，请核对后再试。";
      } else {
        pendingToken ??= current.csrfToken;
        pending.value = body;
        message.value = "本次结果尚未确认，请核对原请求。";
      }
    } finally {
      if (write === request) {
        busy.value = false;
        write = undefined;
      }
      if (!signal.aborted || !form.value) refresh();
    }
  }
  return {
    activate,
    retry,
    sameSidebar,
    done,
    navigation,
    contact,
    form,
    fields,
    busy,
    conflict,
    message,
    pending,
    paused,
    locked,
    completion,
    automaticNotes,
    automaticInput,
    chatBusy,
    guidance,
    useChat,
    clear,
    receive,
    resolve,
    edit,
    submit,
  };
}
