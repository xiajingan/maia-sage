import { computed, ref, shallowRef } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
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
  inspect: HostCheck | undefined,
  refresh: () => void,
  deny: () => void,
) {
  const form = shallowRef<Form>();
  const fields = ref<Fields>(new Map());
  const busy = ref(false);
  const conflict = ref(false);
  const message = ref("");
  const pending = shallowRef<Command>();
  const paused = ref(false);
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
    form.value?.buttons.find((b) => b.completes)?.sources
      .find((source) => source.endsWith(".value"))?.slice(0, -6),
  );
  const automaticNotes = computed({
    get: () => String(fields.value.get(automaticInput.value ?? "") ?? ""),
    set: (value: string) => {
      if (!automaticInput.value || locked.value) return;
      fields.value.set(automaticInput.value, value);
      edit();
    },
  });
  let signature: View["hostConfig"];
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
    signature = undefined;
    form.value = undefined;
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
    signature = hostConfig;
    form.value = next;
  }
  function resolve(keep: boolean) {
    if (!conflict.value || !form.value || busy.value) return;
    if (!keep) fields.value = restore(form.value);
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
  async function submit(buttonId: string, recover = false) {
    const current = form.value;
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
      ...(signature && { sidebarRecipient: current.recipientRef }),
    };
    busy.value = true;
    const request = new AbortController();
    write = request;
    const { signal } = request;
    let sent = false;
    try {
      if (signature) {
        const host = await inspect?.(signature, signal, current.recipientRef);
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
      forgetRequest();
      if (form.value.recordRevision > result.recordRevision) return;
      dirty = false;
      conflict.value = false;
      if (result.receipt === "followup.submitted") {
        done.value = true;
        fields.value.clear();
        message.value = "已提交，正在核对下一项。";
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
        message.value = current.mode === "automatic" ? "自动提交已暂停，请核对任务结果。" : "当前记录或任务已变化，请核对最新内容。";
      } else if (status === 400 || status === 422) {
        forgetRequest();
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
    clear,
    receive,
    resolve,
    edit,
    submit,
  };
}
