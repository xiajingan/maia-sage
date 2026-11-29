import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { chooseTerminalAction, openTerminalMenu, terminalMore } from "./terminal-browser-controls.mjs";

// TC-SAGE-005
export async function checkTerminalBindingControls({ page, card, sample, setTerminals }) {
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const base = "**/api/mud/v1/terminals/101";
  let owner = {
    ...sample, hostname: "前台电脑", access: { state: "registered", version: 4, allowedActions: ["revoke"] },
    binding: { state: "bound", channel: "wecom", accountId: "125", bindingVersion: 5 },
  };
  const reader = { ...owner, terminalId: "102", access: { ...owner.access, allowedActions: [] },
    binding: { state: "bound", channel: "wecom", accountId: "126" } };
  const publish = () => setTerminals([owner, reader]);
  const row = card("101");
  const changes = [];
  let reads = 0;
  await page.route(base, (route) => {
    reads++;
    assert.equal(route.request().headers()["x-maia-terminal-binding"], "1");
    return route.fulfill({ json: owner });
  });
  await page.route(`${base}/binding/unbind`, (route) => {
    changes.push(route.request().postDataJSON());
    if (changes.length === 1) {
      owner = { ...owner, binding: { ...owner.binding, bindingVersion: 6 } };
      publish();
      return route.fulfill({ status: 409, json: { code: "CONFLICT", requestId: "held-binding" } });
    }
    owner = { ...owner, binding: { state: "unbound" } };
    publish();
    return route.fulfill({ status: 204 });
  });
  publish();
  await button(page, "刷新终端").click();
  const readerMenu = await openTerminalMenu(page, card("102"));
  await expect(readerMenu.getByRole("menuitem", { name: "解绑企微账号" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  const openUnbind = () => chooseTerminalAction(page, row, "解绑企微账号");
  const unbindDialog = page.getByRole("dialog", { name: "解绑企微账号" });
  await openUnbind();
  await expect(unbindDialog).toContainText("前台电脑");
  await expect(button(unbindDialog, "取消")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(terminalMore(row)).toBeFocused();
  assert.equal(changes.length, 0);
  await openUnbind();
  await button(unbindDialog, "确认解绑").click();
  await expect(row.getByText(/已核对当前绑定/)).toBeVisible();
  await expect(row.getByText("已绑定", { exact: true })).toBeVisible();
  await openUnbind();
  await button(unbindDialog, "确认解绑").click();
  const bind = button(row, "绑定企微账号");
  await expect(bind).toBeVisible();
  assert.deepEqual(changes, [{ accountId: "125", bindingVersion: 5 }, { accountId: "125", bindingVersion: 6 }]);
  assert.equal(reads, 2);

  const confirmation = `1234567890123.${"a".repeat(64)}`;
  const issues = [];
  let checks = 0;
  const expiresAt = await page.evaluate(() => new Date(Date.now() + 60_000).toISOString());
  await page.route(`${base}/binding/exit-check`, (route) => {
    checks++;
    assert.deepEqual(route.request().postDataJSON(), { instanceId: "20" });
    return route.fulfill({ json: { confirmation } });
  });
  await page.route(`${base}/binding-operations`, (route) => {
    const input = route.request().postDataJSON();
    issues.push(input);
    if (!input.exitConfirmation) return route.fulfill({ status: 409, json: {
      code: "CONFLICT", message: "当前无法发起绑定", requestId: "exit",
      recovery: "终端须空闲且企微已退出，请核对终端后重试。",
    } });
    return route.fulfill({ json: { terminalId: "101", instanceId: "20", operationId: "128",
      phase: "awaiting_member", expiresAt, loginQr: null, account: null, safeReason: null } });
  });
  await bind.click();
  const bindingDialog = page.getByRole("dialog", { name: /企微账号绑定/ });
  const keep = button(bindingDialog, "保留登录");
  await expect(keep).toBeFocused();
  await expect(bindingDialog).not.toContainText(confirmation);
  await keep.click();
  assert.deepEqual(issues, [{ instanceId: "20" }]);
  await button(bindingDialog, "发起绑定").click();
  await expect(keep).toBeFocused();
  await button(bindingDialog, "确认退出并继续绑定").click();
  await expect(bindingDialog.getByText(/正在等待终端返回/)).toBeVisible();
  assert.equal(checks, 2);
  assert.deepEqual(issues.at(-1), { instanceId: "20", exitConfirmation: confirmation });
  await button(bindingDialog, "关闭").click();
  await expect(bind).toBeFocused();
}
