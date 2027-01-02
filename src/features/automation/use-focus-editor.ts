import { computed, ref, watch, type Ref } from "vue";
import type { Template } from "../../api/automation";
import {
  limit,
  pageIndex,
  pageItems,
  setAdvance,
  type Trigger,
} from "./focus-pages";
import {
  prepareLayout,
  removalImpact,
  removeFromLayout,
  unusedId,
} from "./edit-layout";

export function useFocusEditor(
  model: Ref<Template>,
  selection: Ref<string>,
  readonly: () => boolean,
) {
  const pages = computed(() => model.value.focusPages ?? []);
  const current = ref("");
  const index = computed(() =>
    Math.max(
      0,
      pages.value.findIndex((p) => p.id === current.value),
    ),
  );
  const page = computed(() => pages.value[index.value]);
  const items = computed(() =>
    page.value ? pageItems(model.value, page.value) : model.value.components,
  );
  const advance = computed(
    () =>
      page.value?.advance.find((t) => t.componentId === selection.value)?.on,
  );
  function selectPage(position: number) {
    const next = pages.value[position];
    if (!next) return;
    current.value = next.id;
    selection.value = next.componentIds[0] ?? "";
  }
  function reveal(id: string) {
    const target = pages.value[pageIndex(model.value, id)];
    if (target) current.value = target.id;
  }
  watch(selection, reveal, { immediate: true });
  function addPage() {
    if (readonly() || !page.value || pages.value.length >= limit) return;
    pages.value.push({
      id: unusedId("p" + (pages.value.length + 1), pages.value),
      componentIds: [],
      advance: [],
    });
    selectPage(pages.value.length - 1);
  }
  function movePage(offset: number) {
    const to = index.value + offset;
    const source = page.value;
    if (readonly() || !source || !pages.value[to]) return;
    current.value = source.id;
    pages.value.splice(index.value, 1);
    pages.value.splice(to, 0, source);
  }
  function changePage(id: string) {
    const target = pages.value.find((p) => p.id === id);
    const from = page.value;
    const item = selection.value;
    if (
      readonly() ||
      !target ||
      !from ||
      target === from ||
      !from.componentIds.includes(item)
    )
      return;
    from.componentIds = from.componentIds.filter((c) => c !== item);
    const event = advance.value;
    setAdvance(from, item);
    target.componentIds.push(item);
    if (event) setAdvance(target, item, event);
    current.value = target.id;
  }
  function changeAdvance(on: Trigger["on"] | "") {
    if (readonly() || !page.value) return;
    setAdvance(page.value, selection.value, on || undefined);
  }
  function remove(wholePage = false) {
    if (readonly() || (wholePage && pages.value.length <= 1)) return false;
    const ids = wholePage ? [...page.value!.componentIds] : [selection.value];
    const protectedIds: string[] = model.value.components.some((c) => c.action === "bind")
      ? ids.filter((id) => id === "code" || id === "submit")
      : [];
    const removed = ids.filter((id) => !protectedIds.includes(id));
    const impact = removalImpact(model.value, removed);
    if (wholePage || impact.length) {
      const title = wholePage
        ? "删除 P" + (index.value + 1) + " 和本页 " + removed.length + " 个组件" +
          (protectedIds.length ? "，保留绑定控件并移入相邻页" : "")
        : "移除组件";
      const details = impact.length
        ? "将影响以下映射和动作，请重新核对。\n" + impact.join("、") + "\n"
        : "";
      if (!globalThis.confirm(title + "？\n" + details + "确定继续？"))
        return false;
    }
    removeFromLayout(model.value, removed);
    if (wholePage) {
      const old = index.value;
      pages.value.splice(old, 1);
      selectPage(Math.min(old, pages.value.length - 1));
      page.value?.componentIds.push(...protectedIds);
    } else selection.value = items.value[0]?.id ?? "";
    return true;
  }
  function recompose() {
    if (
      readonly() ||
      !globalThis.confirm(
        "将移除旧阶段和宿主条件，保留现有组件与映射。请逐页核对文本、按钮及来源后再发布。确定重新编排？",
      )
    )
      return;
    prepareLayout(model.value, true);
    selectPage(0);
  }
  return {
    pages,
    page,
    index,
    items,
    selectPage,
    reveal,
    addPage,
    movePage,
    changePage,
    advance,
    changeAdvance,
    remove,
    recompose,
  };
}
