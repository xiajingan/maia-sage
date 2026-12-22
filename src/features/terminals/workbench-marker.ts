import { ref, watchEffect } from "vue";
import { workbenchContext } from "../../api/workbench-view";

export function useWorkbenchMarker(current: () => object | undefined, stage: "task" | "account", form?: () => boolean) {
  const label = ref<string>();
  watchEffect((clean) => {
    label.value = undefined;
    const value = workbenchContext(current());
    if (!value || value.startsWith("task.") !== (stage === "task")) return;
    if (form?.() && !value.startsWith("form.")) return;
    const remaining = Number(value.split(".")[1]) - Date.now();
    if (remaining <= 0 || remaining > 35000) return;
    label.value = "本轮页面 " + value;
    const timeout = globalThis.setTimeout(() => { label.value = undefined; }, remaining);
    clean(() => globalThis.clearTimeout(timeout));
  });
  return label;
}
