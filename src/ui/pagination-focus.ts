import { nextTick } from "vue";

/** Restore keyboard navigation if the page request removed or disabled the focused control. */
export async function withPaginationFocus(
  readPage: () => Promise<void> | void,
  getList: () => HTMLElement | null,
) {
  await readPage();
  await nextTick();
  const list = getList();
  if (list && list.ownerDocument.activeElement === list.ownerDocument.body) {
    const nextAction = list.querySelector<HTMLButtonElement>(".pagination button:enabled");
    (nextAction ?? list).focus();
  }
}
