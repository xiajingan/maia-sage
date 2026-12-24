import { nextTick } from "vue";


export type ListPosition = {
  itemId: string;
  scrollY?: number;
  cursor?: string;
  search?: string;
  attentionOnly?: boolean;
  objectName?: string;
};

/** Restore keyboard navigation if the page request removed or disabled the focused control. */
export async function withPaginationFocus(
  readPage: () => Promise<void> | void,
  getList: () => HTMLElement | null,
  returnItemId?: string,
) {
  await readPage();
  await nextTick();
  const list = getList();
  if (list?.isConnected && list.ownerDocument.activeElement === list.ownerDocument.body) {
    const originalAction = returnItemId
      ? list.querySelector<HTMLElement>(`[data-list-action="${CSS.escape(returnItemId)}"]`)
      : null;
    const pageAction = list.querySelector<HTMLButtonElement>(".pagination button:enabled");
    (originalAction ?? pageAction ?? list).focus();
  }
}
