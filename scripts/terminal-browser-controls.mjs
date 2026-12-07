import { expect } from "@playwright/test";

export function terminalMore(row) {
  return row.getByRole("button", { name: "更多", exact: true });
}

export async function openTerminalMenu(page, row, viaKeyboard = false) {
  const more = terminalMore(row);
  if (viaKeyboard) {
    await more.focus();
    await more.press("Enter");
  } else {
    await more.click();
  }
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const menu = page.locator(`[id="${await more.getAttribute("aria-controls")}"]`);
  await expect(menu).toBeVisible();
  return menu;
}

export async function chooseTerminalAction(page, row, label) {
  const menu = await openTerminalMenu(page, row);
  await menu.getByRole("menuitem", { name: label, exact: true }).click();
  await expect(menu).toBeHidden();
}
