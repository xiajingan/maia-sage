import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { chooseTerminalAction, openTerminalMenu, terminalMore } from "./terminal-browser-controls.mjs";

// TC-SAGE-005
export async function checkTerminalBindingControls({ page, card, sample, instance, setTerminals }) {
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const base = "**/api/mud/v1/terminals/101";
  let owner = {
    ...sample, hostname: "前台电脑", access: { state: "registered", version: 4, allowedActions: ["revoke"] },
    wecomLogin: { state: "signed_out", observedAt: await page.evaluate(() => new Date().toISOString()) },
    binding: { state: "bound", channel: "wecom", accountId: "125", bindingVersion: 5, instanceId: "20" },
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
    assert.equal(route.request().headers()["x-maia-terminal-relogin"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-verify-login"], "1");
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
  const relogin = button(row, "重新登录企微");
  await expect(relogin).toBeVisible();
  await expect(button(card("102"), "重新登录企微")).toHaveCount(0);
  const initialViewport = page.viewportSize();
  for (const width of [1024, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const layout = await row.locator(".resource-actions").evaluate((actions) => {
      const bounds = actions.getBoundingClientRect();
      const boxes = Array.from(actions.children, (child) => child.getBoundingClientRect());
      const centers = boxes.map((box) => box.top + box.height / 2);
      return {
        rows: Math.max(...centers) - Math.min(...centers),
        fits: boxes.every((box) => box.left >= bounds.left - 1 && box.right <= bounds.right + 1),
      };
    });
    assert.ok(layout.rows <= 1 && layout.fits, `Terminal actions must fit on one line at ${width}px`);
  }
  await page.setViewportSize(initialViewport);
  const reloginRound = {
    terminalId: "101", instanceId: "20", operationId: "129", phase: "awaiting_member", relogin: true,
    expiresAt: await page.evaluate(() => new Date(Date.now() + 60_000).toISOString()),
    loginQr: { imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yoAAAAASUVORK5CYII=",
      expiresAt: await page.evaluate(() => new Date(Date.now() + 60_000).toISOString()) },
    account: null, safeReason: null,
  };
  const roundPath = `${base}/binding-operations`;
  const exitPath = `${base}/wecom-exit-operations`;
  const exitRounds = [];
  let confirmed = 0;
  let starts = 0;
  let originalReads = 0;
  const mismatchRound = { ...reloginRound, phase: "failed", loginQr: null, safeReason: "relogin_identity_mismatch" };
  const evidence = { digest: "a".repeat(64),
    imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhakAAAAASUVORK5CYII=" };
  let cleanup = { operationId: "131", terminalId: "101", mode: "relogin_cleanup", phase: "awaiting_confirmation",
    expiresAt: reloginRound.expiresAt, unbound: false, evidence };
  await page.route(`**/api/mud/v1/workspaces/1/channel-app-instances/${instance.instanceId}`, (route) => route.fulfill({ json: instance }));
  await page.route(roundPath, (route) => {
    assert.deepEqual(route.request().postDataJSON(), { instanceId: "20", relogin: { accountId: "125", bindingVersion: 5 } });
    return route.fulfill({ json: { ...reloginRound, operationId: ++starts === 1 ? "129" : "130" } });
  });
  await page.route(`${roundPath}/129`, (route) => {
    originalReads++;
    owner = { ...owner, wecomLogin: { ...owner.wecomLogin, state: "signed_in" },
      binding: { ...owner.binding, loginVerification: "unverified" } };
    publish();
    return route.fulfill({ json: mismatchRound });
  });
  await page.route(`${exitPath}`, (route) => {
    const { requestId, ...intent } = route.request().postDataJSON();
    assert.match(requestId, /^[a-f0-9-]{36}$/);
    exitRounds.push(intent);
    return route.fulfill({ json: cleanup });
  });
  await page.route(`${exitPath}/131`, (route) => route.fulfill({ json: cleanup }));
  await page.route(`${exitPath}/131/confirm`, (route) => {
    assert.deepEqual(route.request().postDataJSON(), { evidenceDigest: evidence.digest });
    confirmed++;
    cleanup = { ...cleanup, phase: "completed", evidence: undefined };
    return route.fulfill({ json: cleanup });
  });
  await page.route(`${roundPath}/130`, (route) => {
    owner = { ...owner, wecomLogin: { ...owner.wecomLogin, state: "signed_in" },
      binding: { ...owner.binding, loginVerification: "verified" } };
    publish();
    return route.fulfill({ json: { ...reloginRound, operationId: "130", phase: "completed", loginQr: null,
      account: { accountId: "125", corporationId: "corp", memberId: "member", memberNamespace: "wecom.test" } } });
  });
  await relogin.click();
  const reloginDialog = page.getByRole("dialog", { name: /重新登录企微/ });
  await expect(reloginDialog.getByRole("img", { name: /本轮企业微信登录二维码/ })).toBeVisible();
  await expect(reloginDialog).toContainText("请在手机企业微信中选择「青禾科技」的原绑定账号后扫码。");
  await expect(reloginDialog.getByRole("combobox", { name: "绑定企业" })).toHaveCount(0);
  await page.clock.fastForward(3000);
  await expect(reloginDialog).toContainText("扫码账号与终端原绑定账号不一致");
  await expect(reloginDialog.getByRole("img")).toHaveCount(0);
  assert.equal(exitRounds.length, 0);
  await button(reloginDialog, "关闭").click();
  await page.reload();
  const verify = button(row, "再次核验");
  await expect(verify).toBeVisible();
  const saved = await page.evaluate(() => sessionStorage.getItem("sage.wecom-relogin.pending.1.2"));
  assert.equal(JSON.parse(saved)[0].operationId, "129");
  assert.doesNotMatch(saved, /data:image|imageDataUrl|digest/);
  await verify.click();
  const cleanupAction = button(reloginDialog, "核对并退出本轮扫码账号");
  await expect(cleanupAction).toBeEnabled();
  await expect(button(reloginDialog, "再次核验")).toBeEnabled();
  assert.equal(starts, 1);
  assert.ok(originalReads >= 2);
  await cleanupAction.click();
  const cleanupDialog = page.getByRole("dialog", { name: "退出本轮扫码的企微账号" });
  await expect(cleanupDialog.getByRole("img", { name: "终端上当前登录的企微身份" })).toBeVisible();
  assert.deepEqual(exitRounds, [{ mode: "relogin_cleanup", reloginOperationId: "129" }]);
  assert.equal(confirmed, 0);
  await button(cleanupDialog, "确认").click();
  await expect(cleanupDialog).toContainText("企业微信已退出");
  await button(cleanupDialog, "确认").click();
  await expect(reloginDialog).toContainText("等待终端报告企微已退出");
  await expect(button(reloginDialog, "重新发起登录")).toHaveCount(0);
  await page.clock.fastForward(3000);
  owner = { ...owner, wecomLogin: { state: "signed_out", observedAt: await page.evaluate(() => new Date().toISOString()) } };
  publish();
  await page.clock.fastForward(3000);
  await button(reloginDialog, "重新发起登录").click();
  await expect(reloginDialog.getByRole("img", { name: /本轮企业微信登录二维码/ })).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(reloginDialog).toContainText("已重新登录原绑定企微账号");
  await button(reloginDialog, "关闭").click();
  await expect(row.getByText("已绑定", { exact: true })).toBeVisible();
  await expect(relogin).toHaveCount(0);
  assert.equal(changes.length, 0);
  assert.equal(confirmed, 1);
  assert.equal(starts, 2);
  await page.unroute(roundPath);
  await page.unroute(exitPath);
  await page.unroute(`${exitPath}/131`);
  await page.unroute(`${exitPath}/131/confirm`);

  owner = { ...owner, binding: { ...owner.binding, loginVerification: "unverified" } };
  publish();
  await page.evaluate(() => sessionStorage.removeItem("sage.wecom-relogin.pending.1.2"));
  await page.reload();
  await expect(row.getByText("绑定账号待核验", { exact: true })).toBeVisible();
  await expect(row.getByText("企微已登录", { exact: true })).toHaveCount(0);
  let reverifyStarts = 0;
  const verifying = { ...reloginRound, verifyExisting: true };
  await page.route(roundPath, (route) => {
    assert.deepEqual(route.request().postDataJSON(), { instanceId: "20",
      relogin: { accountId: "125", bindingVersion: 5, verifyExisting: true } });
    return route.fulfill({ json: { ...verifying, operationId: ++reverifyStarts === 1 ? "132" : "133" } });
  });
  let receiptReads = 0;
  await page.route(`${roundPath}/132`, (route) => route.fulfill({ json: {
    ...mismatchRound, operationId: "132", verifyExisting: true,
    actionResults: { login: "succeeded", execute: ++receiptReads === 1 ? "pending_receipt" : "partial" },
  } }));
  await page.route(`${roundPath}/133`, (route) => {
    owner = { ...owner, binding: { ...owner.binding, loginVerification: "verified" } };
    publish();
    return route.fulfill({ json: { ...verifying, operationId: "133", phase: "completed", loginQr: null,
      actionResults: { execute: "succeeded" },
      account: { accountId: "125", corporationId: "corp", memberId: "member", memberNamespace: "wecom.test" } } });
  });
  await verify.click();
  const verifyDialog = page.getByRole("dialog", { name: /再次核验企微登录/ });
  await expect(verifyDialog).toContainText("正在核验当前登录的企微账号");
  await expect(verifyDialog.getByRole("img")).toHaveCount(0);
  await page.clock.fastForward(3000);
  await expect(verifyDialog).toContainText("当前企微账号与终端原绑定账号不一致");
  await expect(button(verifyDialog, "核对并退出本轮扫码账号")).toHaveCount(0);
  await expect(verifyDialog.getByLabel("动作执行结果")).toContainText("等待执行回执");
  await expect(button(verifyDialog, "再次核验")).toHaveCount(0);
  await page.clock.fastForward(3000);
  await expect(verifyDialog.getByLabel("动作执行结果")).toContainText("部分完成");
  await expect(verifyDialog).toContainText("当前企微账号与终端原绑定账号不一致");
  await page.clock.fastForward(3000);
  assert.equal(receiptReads, 2);
  assert.equal(reverifyStarts, 1);
  await button(verifyDialog, "再次核验").click();
  await expect(verifyDialog).toContainText("正在核验当前登录的企微账号");
  await page.clock.fastForward(3000);
  await expect(verifyDialog).toContainText("已核验为原绑定企微账号");
  await expect(verifyDialog.getByLabel("动作执行结果")).toContainText("提交绑定码动作");
  await expect(verifyDialog.getByLabel("动作执行结果")).toContainText("成功");
  await button(verifyDialog, "关闭").click();
  await expect(row.getByText("检测到企微主窗口", { exact: true })).toBeVisible();
  await expect(row.getByText("当前登录账号已核验", { exact: true })).toBeVisible();
  await expect(verify).toHaveCount(0);
  await expect(row.getByText("绑定账号待核验", { exact: true })).toHaveCount(0);
  assert.equal(reverifyStarts, 2);
  assert.equal(changes.length, 0);
  await page.unroute(roundPath);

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
  await expect(button(row, "退出企微")).toBeVisible();
  const bind = button(row, "绑定企微账号");
  await expect(bind).toHaveCount(0);
  owner = { ...owner, wecomLogin: { state: "unknown", observedAt: await page.evaluate(() => new Date().toISOString()) } };
  publish();
  await button(page, "刷新终端").click();
  await expect(bind).toBeVisible();
  assert.deepEqual(changes, [{ accountId: "125", bindingVersion: 5 }, { accountId: "125", bindingVersion: 6 }]);
  assert.equal(reads, 2);

  const issues = [];
  let signedOut = false;
  const expiresAt = await page.evaluate(() => new Date(Date.now() + 60_000).toISOString());
  await page.route(`${base}/binding/exit-check`, () => {
    throw new Error("The binding window must not request an exit confirmation");
  });
  await page.route(`${base}/binding-operations`, (route) => {
    issues.push(route.request().postDataJSON());
    if (!signedOut) return route.fulfill({ status: 409, json: {
      code: "CONFLICT", message: "当前无法发起绑定", requestId: "exit",
      recovery: "终端须空闲且企微已退出，请核对终端后重试。",
    } });
    return route.fulfill({ json: { terminalId: "101", instanceId: "20", operationId: "128",
      phase: "awaiting_member", expiresAt, loginQr: null, account: null, safeReason: null } });
  });
  const bindingDialog = page.getByRole("dialog", { name: /企微账号绑定/ });
  const instances = "**/api/mud/v1/workspaces/1/channel-app-instances";
  let held;
  await page.route(instances, (route) => { held = route; }, { times: 1 });
  await bind.click();
  await expect.poll(() => Boolean(held)).toBe(true);
  owner = { ...owner, wecomLogin: { state: "signed_in", observedAt: await page.evaluate(() => new Date().toISOString()) } };
  publish();
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("先退出企微");
  await held.fulfill({ json: { items: [instance], nextCursor: null } });
  await page.clock.fastForward(3000);
  await expect(button(bindingDialog, "发起绑定")).toHaveCount(0);
  assert.equal(issues.length, 0);
  await button(bindingDialog, "关闭").click();
  owner = { ...owner, wecomLogin: { state: "unknown", observedAt: await page.evaluate(() => new Date().toISOString()) } };
  publish();
  await button(page, "刷新终端").click();
  await bind.click();
  await expect(bindingDialog).toContainText("尚未进入待扫码状态");
  signedOut = true;
  await button(bindingDialog, "发起绑定").click();
  await expect(bindingDialog.getByText(/正在等待终端返回/)).toBeVisible();
  assert.deepEqual(issues, [{ instanceId: "20" }, { instanceId: "20" }]);
  await button(bindingDialog, "关闭").click();
  await expect(bind).toBeFocused();
}
