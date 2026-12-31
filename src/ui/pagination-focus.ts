import { nextTick } from "vue";

export type ListPosition = {
  itemId: string;
  scrollY?: number;
  cursor?: string;
  search?: string;
  attentionOnly?: boolean;
  objectName?: string;
};

function findAction(list: HTMLElement, id?: string) {
  return id
    ? list.querySelector<HTMLElement>(`[data-list-action="${CSS.escape(id)}"]`)
    : null;
}

/** Restore the row from the previous visit without waiting for a background refresh. */
export async function restoreListPosition(
  getList: () => HTMLElement | null,
  position: ListPosition,
) {
  await nextTick();
  const list = getList();
  if (!list?.isConnected) return;
  const action = findAction(list, position.itemId);
  (action ?? list).focus({ preventScroll: true });
  if (position.scrollY !== undefined) globalThis.scrollTo(0, position.scrollY);
}

/** Restore keyboard navigation if the page request removed or disabled the focused control. */
export async function withPaginationFocus(
  readPage: () => Promise<void> | void,
  getList: () => HTMLElement | null,
  returnItemId?: string,
) {
  await readPage();
  await nextTick();
  const list = getList();
  if (
    list?.isConnected &&
    list.ownerDocument.activeElement === list.ownerDocument.body
  ) {
    const originalAction = findAction(list, returnItemId);
    const pageAction = list.querySelector<HTMLButtonElement>(
      ".pagination button:enabled",
    );
    (originalAction ?? pageAction ?? list).focus();
  }
}
