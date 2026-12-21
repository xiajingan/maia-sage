import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { chooseTerminalAction, openTerminalMenu } from "./terminal-browser-controls.mjs";

export async function checkTerminalWecomExit({ page, card, sample, setTerminals }) {
  const terminal = {
    ...sample,
    access: { state: "registered", version: 1, allowedActions: ["pause", "revoke"] },
    wecomLogin: { state: "signed_in", observedAt: sample.lastSeenAt },
    binding: { state: "bound", channel: "wecom", accountId: "125", bindingVersion: 1 },
  };
  const publish = () => setTerminals([
    terminal,
    { ...terminal, terminalId: "102", binding: { state: "unbound" }, access: { ...terminal.access, allowedActions: [] } },
  ]);
  const row = card("101");
  const endpoint = "**/api/mud/v1/terminals/101/wecom-exit-operations";
  const evidence = {
    digest: "a".repeat(64),
    imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhakAAAAASUVORK5CYII=",
  };
  let writes = 0;
  let cancellations = 0;
  let operation;
  let blockedAt;
  const workspaceConflict = {
    code: "CONFLICT", message: "操作冲突", requestId: "another-workspace",
    recovery: "这台设备已在其他工作空间绑定企微账号，请在原工作空间处理。",
  };
  await page.route(endpoint, async (route) => {
    assert.equal(route.request().method(), "POST");
    assert.equal(route.request().headers().authorization, "Bearer browser-fixture");
    const { requestId, ...intent } = route.request().postDataJSON();
    assert.match(requestId, /^[a-f0-9-]{36}$/);
    assert.deepEqual(intent, operation.mode === "exit" ? { mode: "exit" } : { mode: "unbind_and_exit", accountId: "125", bindingVersion: 1 });
    if (blockedAt === "start") return route.fulfill({ status: 409, json: workspaceConflict });
    await route.fulfill({ json: operation });
  });
  await page.route(`${endpoint}/110`, (route) => route.fulfill({ json: operation }));
  await page.route(`${endpoint}/110/confirm`, async (route) => {
    assert.deepEqual(route.request().postDataJSON(), { evidenceDigest: evidence.digest });
    if (blockedAt === "confirm") return route.fulfill({ status: 409, json: workspaceConflict });
    writes++;
    if (operation.mode === "exit") {
      operation = { ...operation, phase: "completed", evidence: undefined };
      return route.fulfill({ json: operation });
    }
    terminal.binding = { state: "unbound" };
    publish();
    operation = { ...operation, phase: "failed", unbound: true, evidence: undefined, reason: "DEVICE_EXIT_FAILED" };
    await route.fulfill({ status: 503, json: { code: "UNAVAILABLE", requestId: "exit-confirm-lost" } });
  });
  await page.route(`${endpoint}/110/cancel`, async (route) => {
    assert.deepEqual(route.request().postDataJSON(), {});
    operation = { ...operation, phase: "cancelled", evidence: undefined };
    cancellations++;
    await route.fulfill({ json: operation });
  });

  operation = {
    operationId: "110", terminalId: "101", mode: "unbind_and_exit",
    phase: "awaiting_confirmation", unbound: false, evidence,
    expiresAt: await page.evaluate(() => new Date(Date.now() + 60_000).toISOString()),
  };
  const refresh = page.getByRole("button", { name: "刷新终端", exact: true });
  const now = await page.evaluate(() => Date.now());
  for (const observation of [undefined, { state: "unknown", observedAt: new Date(now).toISOString() },
    { state: "signed_in", observedAt: new Date(now - 45000).toISOString() }]) {
    terminal.wecomLogin = observation;
    publish();
    await refresh.click();
    await expect(row).toContainText("企微窗口待确认");
    const menu = await openTerminalMenu(page, row);
    await expect(menu.getByRole("menuitem", { name: "解绑并退出企微" })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: "解绑企微账号", exact:true })).toBeEnabled();
    await menu.press("Escape");
  }
  terminal.wecomLogin = {state:"signed_in",observedAt:await page.evaluate(() => new Date().toISOString())};
  publish();
  await refresh.click();
  await expect(row).toContainText("检测到企微主窗口");
  const allowed = await openTerminalMenu(page, row);
  await expect(allowed.getByRole("menuitem", { name: "退出企微", exact: true })).toHaveCount(0);
  await expect(allowed.getByRole("menuitem", { name: "解绑企微账号", exact: true })).toBeEnabled();
  await allowed.press("Escape");
  const otherMenu = await openTerminalMenu(page, card("102"));
  await expect(otherMenu.getByRole("menuitem", { name: "退出企微", exact: true })).toHaveCount(0);
  await otherMenu.press("Escape");
  await expect(card("102").getByRole("button", { name: /绑定企微账号|退出企微/ })).toHaveCount(0);
  await expect(card("102")).toContainText("请联系终端管理员");

  await chooseTerminalAction(page, row, "解绑并退出企微");
  const unbindExit = page.getByRole("dialog", { name: "解绑并退出企微" });
  await expect(unbindExit.getByRole("img", { name: "终端上当前登录的企微身份" })).toBeVisible();
  await expect(unbindExit.getByRole("button")).toHaveText(["取消", "确认"]);
  const confirmUnbind = unbindExit.getByRole("button", { name: "确认", exact: true });
  terminal.wecomLogin = { ...terminal.wecomLogin, state: "unknown" };
  publish();
  await page.clock.fastForward(3000);
  await expect(confirmUnbind).toBeDisabled();
  await expect(unbindExit.getByRole("img")).toHaveCount(0);
  await expect(unbindExit.getByRole("alert")).toContainText("请重新核对");
  assert.equal(writes, 0);
  terminal.wecomLogin = { state: "signed_in", observedAt: await page.evaluate(() => new Date().toISOString()) };
  publish();
  await page.clock.fastForward(3000);
  await expect(unbindExit.getByRole("img")).toBeVisible();
  await confirmUnbind.click();
  await expect(unbindExit.getByRole("img")).toHaveCount(0);
  await unbindExit.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(cancellations, 0);
  const pending = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sage.wecom-exit.pending.1.2")));
  assert.equal(pending[0].operationId, "110");
  assert.doesNotMatch(JSON.stringify(pending), /data:image|digest|[a-zA-Z]DataUrl/);
  await page.getByRole("link", { name: "账号", exact: true }).click();
  await page.getByRole("link", { name: "终端", exact: true }).click();
  await chooseTerminalAction(page, row, "查看企微退出操作");
  await expect(unbindExit).toContainText("已解绑");
  await expect(unbindExit).toContainText("企业微信退出未完成");
  assert.equal(writes, 1);
  await unbindExit.getByRole("button", { name: "确认", exact: true }).click();

  operation = { ...operation, mode: "exit", phase: "awaiting_confirmation", unbound: false, reason: undefined, evidence };
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  const exit = page.getByRole("dialog", { name: "退出企微" });
  await expect(exit.getByRole("img")).toBeVisible();
  await expect(exit.getByRole("button")).toHaveText(["取消", "确认"]);
  await exit.getByRole("button", { name: "取消", exact: true }).click();
  await expect(exit).toHaveCount(0);
  await expect.poll(() => cancellations).toBe(1);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("sage.wecom-exit.pending.1.2"))).toBeNull();

  await expect(row).toContainText("再次操作前请先返回企微主窗口");
  operation = { ...operation, phase: "unknown" };
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  await expect(exit).toContainText("退出结果未知");
  await exit.getByRole("button", { name: "稍后处理", exact: true }).click();
  assert.equal(cancellations, 1);
  await chooseTerminalAction(page, row, "查看企微退出操作");
  await expect(exit).toContainText("请人工核对");
  await exit.getByRole("button", { name: "我已知晓", exact: true }).click();
  await expect(row).toContainText("退出结果未知");
  await expect(row.getByRole("button", { name: /绑定企微账号|退出企微/ })).toHaveCount(0);
  await page.clock.fastForward(3000);
  terminal.wecomLogin = { state: "signed_in", observedAt: await page.evaluate(() => new Date().toISOString()) };
  publish();
  await refresh.click();
  await expect(row.getByRole("button", { name: "退出企微" })).toBeVisible();
  operation = { ...operation, phase: "awaiting_confirmation", evidence };
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  await expect(exit).toContainText("请核对截图中的公司名称、用户名和头像");
  assert.equal(writes, 1);
  await page.keyboard.press("Escape");
  await expect(exit).toHaveCount(0);
  await expect.poll(() => cancellations).toBe(2);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("sage.wecom-exit.pending.1.2"))).toBeNull();

  operation = { ...operation, phase: "awaiting_confirmation", evidence };
  blockedAt = "start";
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  await expect(exit.getByRole("alert")).toContainText(workspaceConflict.recovery);
  await expect(exit.getByRole("img")).toHaveCount(0);
  await exit.getByRole("button", { name: "确认", exact: true }).click();

  blockedAt = "confirm";
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  await expect(exit.getByRole("img")).toBeVisible();
  await exit.getByRole("button", { name: "确认", exact: true }).click();
  await expect(exit.getByRole("alert")).toContainText(workspaceConflict.recovery);
  await expect(exit.getByRole("img")).toHaveCount(0);
  await expect(exit.getByRole("button")).toHaveText(["取消", "确认"]);
  await exit.getByRole("button", { name: "确认", exact: true }).click();
  assert.equal(cancellations, 2);

  blockedAt = undefined;
  const bindingUrl = "**/api/mud/v1/terminals/101/binding-operations";
  let bindCount = 0;
  await page.route(bindingUrl, (route) => {
    bindCount++;
    return route.fulfill({ status: 409, json: workspaceConflict });
  });
  await row.getByRole("button", { name: "退出企微", exact: true }).click();
  await expect(exit.getByRole("img")).toBeVisible();
  await exit.getByRole("button", { name: "确认", exact: true }).click();
  await expect(exit).toContainText("退出成功");
  await expect(exit).toContainText("绑定企微账号");
  await exit.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("等待终端上报");
  await expect(row.getByRole("button", { name: /绑定企微账号|退出企微/ })).toHaveCount(0);
  await page.clock.fastForward(3000);
  terminal.wecomLogin = { state: "signed_out", observedAt: await page.evaluate(() => new Date().toISOString()) };
  publish();
  await refresh.click();
  await expect(row).toContainText("检测到企微登录窗口");
  const bind = row.getByRole("button", { name: "绑定企微账号" });
  await expect(bind).toBeEnabled();
  assert.equal(bindCount, 0);
  await bind.click();
  await expect.poll(() => bindCount).toBe(1);
  await page.getByRole("dialog", { name: "企微账号绑定" }).getByRole("button", { name: "关闭" }).click();
  await page.unroute(bindingUrl);
}
