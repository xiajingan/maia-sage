import { computed, ref, shallowRef } from "vue";
import type { Template } from "../../api/automation";
import { pageItems, type Item } from "./focus-pages";
import { submissionButton } from "./followup";

type Attempt = {
  item: Item;
  onSuccess: boolean;
  values: Map<string, string | boolean>;
};
export const sampleMessage = "你好，祝你今天工作顺利！";
export function useSimulation(template: Template) {
  const position = ref(0);
  const page = computed(() => template.focusPages?.[position.value]);
  const items = computed(() =>
    page.value ? pageItems(template, page.value) : [],
  );
  const completed = ref(0);
  const actor = ref("本人");
  const values = ref(new Map<string, string | boolean>());
  const output = ref("");
  const outcome = ref<"success" | "failed" | "unknown">("success");
  const pending = shallowRef<Attempt & { unknown: boolean }>();
  const completion = submissionButton(template);
  const automaticInput = template.bindings
    ?.find((b) => b.button === completion)
    ?.inputs.notes.split(".")[0];
  const followup = template.purpose === "customer_followup";
  const reports = ref<string[]>([]);
  const awaitingReport = ref(false);
  const run = ref(0);
  function firstPage() {
    run.value++;
    position.value = 0;
    values.value.clear();
    pending.value = undefined;
    awaitingReport.value = false;
  }
  function start(mode: string) {
    actor.value = mode;
    outcome.value = "success";
    output.value = "";
    completed.value = 0;
    reports.value = [];
    firstPage();
  }
  function finish(report: string) {
    if (report) reports.value.push(report);
    completed.value++;
    firstPage();
  }
  function resolve(attempt: Attempt) {
    const { item, onSuccess, values: snapshot } = attempt;
    if (outcome.value !== "success") {
      const unknown = outcome.value === "unknown";
      pending.value = { ...attempt, unknown };
      output.value =
        item.label + (unknown ? "结果未知，请核对原请求。" : "操作失败。");
      return;
    }
    pending.value = undefined;
    if (onSuccess) position.value++;
    if (item.type === "contact") output.value = "模拟打开会话成功。";
    if (item.action === "fill") {
      const source = template.components.find(
        (c) => c.id + ".content" === item.source,
      );
      output.value =
        "已模拟填入，未发送。" + (source?.content ?? sampleMessage);
      if (!followup) {
        if (actor.value === "Celt") awaitingReport.value = true;
        else finish("未知");
      }
    }
    if (item.action !== "invoke") return;
    const binding = template.bindings?.find((b) => b.button === item.id);
    if (!binding) return;
    if (item.id === completion) {
      output.value = "模拟提交成功 · followup.submitted";
      finish("");
      return;
    }
    const note = snapshot.get(binding.inputs.notes.split(".")[0]!);
    const checked =
      snapshot.get(binding.inputs.needsFollowUp?.split(".")[0] ?? "") === true;
    output.value =
      "模拟保存成功 · followup.saved · " +
      (note || "空白草稿") +
      " · 需要后续跟进 " +
      (checked ? "是" : "否");
  }
  function invoke(id: string) {
    if (pending.value || awaitingReport.value || completed.value >= 2) return;
    const item = items.value.find((c) => c.id === id);
    if (!item) return;
    const on = page.value?.advance.find((t) => t.componentId === id)?.on;
    if (
      item.id === completion &&
      automaticInput &&
      !String(values.value.get(automaticInput) ?? "").trim()
    ) {
      output.value = "请填写跟进内容。";
      return;
    }
    if (
      item.action === "next" ||
      item.action === "reset" ||
      item.action === "validate"
    ) {
      if (on) position.value++;
      output.value = "";
      return;
    }
    if (on === "click") position.value++;
    resolve({
      item,
      onSuccess: on === "success",
      values: new Map(values.value),
    });
  }
  function retry() {
    if (pending.value && !pending.value.unknown) resolve(pending.value);
  }
  function check() {
    if (pending.value?.unknown) resolve(pending.value);
  }
  return {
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
  };
}
