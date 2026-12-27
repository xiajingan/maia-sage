import { ref, watchEffect } from "vue";
import { workbenchContext } from "../../api/workbench-view";

export function useWorkbenchMarker(current: () => object | undefined, stage: "task" | "entry" | "form") {
  const label = ref<string>();
  watchEffect((clean) => {
    label.value = undefined;
    const value = workbenchContext(current());
    if (!value?.startsWith(stage + ".")) return;
    const remaining = Number(value.split(".")[1]) - Date.now();
    if (remaining <= 0 || remaining > 35000) return;
    label.value = "本轮页面 " + value;
    const timeout = globalThis.setTimeout(() => { label.value = undefined; }, remaining);
    clean(() => globalThis.clearTimeout(timeout));
  });
  return label;
}
