import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { chooseTerminalAction, openTerminalMenu, terminalMore } from "./terminal-browser-controls.mjs";

// TC-SAGE-007
export async function checkTerminalAccess({ page, card, sample, setTerminals }) {
  const registered = (version, own = true) => ({
    state: "registered", version, allowedActions: own ? ["pause", "revoke"] : [],
  });
  const paused = (version) => ({
    state: "paused", version, allowedActions: ["resume", "revoke"],
  });
  const owner = { ...sample, hostname: "前台电脑", access: registered(1) };
  const user = { ...sample, terminalId: "102", hostname: "使用终端", access: registered(1, false) };
  const publish = () => setTerminals([owner, user]);
  publish();

  const terminal = card("101");
  const trigger = (name) => terminal.getByRole("button", { name, exact: true });
  const hasState = (label) => terminal.getByText(label, { exact: true }).first();
  const choose = (label) => chooseTerminalAction(page, terminal, label);
  const go = (label) => page.getByRole("link", { name: label, exact: true }).click();
  const writes = [];
  const detailReads = [];
  let reply;
  let detailFailure;
  let delayDetail;
  await page.route("**/api/mud/v1/terminals/101", (route) => {
    const request = route.request();
    assert.equal(request.method(), "GET");
    assert.equal(request.headers()["x-maia-terminal-access"], "1");
    assert.equal(request.headers().authorization, "Bearer browser-fixture");
    detailReads.push(request.url());
    if (detailFailure)
      return route.fulfill({ status: detailFailure, json: {
        code: detailFailure === 404 ? "NOT_FOUND" : "UNAVAILABLE",
        requestId: "detail-request",
      } });
    if (delayDetail) return delayDetail(route);
    return route.fulfill({ json: owner });
  });
  await page.route("**/api/mud/v1/terminals/101/access", async (route) => {
    assert.equal(route.request().method(), "POST");
    assert.equal(route.request().headers().authorization, "Bearer browser-fixture");
    const body = route.request().postDataJSON();
    writes.push(body);
    await reply(route);
  });
  await go("终端");
  await trigger("详情").click();
  await expect(hasState("已激活")).toBeVisible();
  await expect(trigger("暂停接入")).toHaveCount(0);
  const useMenu = await openTerminalMenu(page, card("102"));
  await expect(useMenu.getByRole("menuitem", { name: /^(暂停|恢复|解除)接入$/ })).toHaveCount(0);
  await useMenu.press("Escape");
  await expect(terminalMore(card("102"))).toBeFocused();

  const pauseRequest = Promise.withResolvers();
  reply = async (route) => {
    await pauseRequest.promise;
    owner.access = paused(2);
    await route.fulfill({ json: owner.access });
  };
  await choose("暂停接入");
  await expect(terminal.getByRole("status")).toContainText("正在提交");
  const pendingMenu = await openTerminalMenu(page, terminal);
  await expect(pendingMenu.getByRole("menuitem", { name: "暂停接入" })).toBeDisabled();
  await expect(pendingMenu.getByRole("menuitem", { name: "解除接入" })).toBeDisabled();
  await pendingMenu.getByText("暂停接入", { exact: true }).dispatchEvent("click");
  await pendingMenu.press("Escape");
  await expect(hasState("已激活")).toBeVisible();
  pauseRequest.resolve();
  await expect(hasState("已暂停")).toBeVisible();
  await expect(hasState("在线")).toBeVisible();
  await expect(terminal.locator(`time[datetime="${sample.lastSeenAt}"]`)).toBeVisible();
  assert.deepEqual(writes, [{ action: "pause", expectedVersion: 1 }]);

  detailFailure = 503;
  reply = async (route) => {
    owner.access = registered(3);
    await route.fulfill({ status: 503, json: { code: "RESULT_UNKNOWN", requestId: "change-request" } });
  };
  await choose("恢复接入");
  await expect(terminal.getByRole("status")).toContainText("接入变更结果未知");
  await expect(terminal.getByRole("status")).toContainText("change-request");
  const unresolvedMenu = await openTerminalMenu(page, terminal);
  await expect(unresolvedMenu.getByRole("menuitem", { name: "恢复接入" })).toBeDisabled();
  await unresolvedMenu.press("Escape");
  await expect(hasState("已暂停")).toBeVisible();
  detailFailure = undefined;
  await trigger("核对接入状态").click();
  await expect(hasState("已激活")).toBeVisible();
  assert.equal(detailReads.length, 2);
  assert.deepEqual(writes.at(-1), { action: "resume", expectedVersion: 2 });
  assert.equal(writes.length, 2);

  // A different manager paused the terminal before the current view submitted.
  reply = async (route) => {
    owner.access = paused(4);
    await route.fulfill({ status: 409, json: { code: "CONFLICT", requestId: "conflict-request" } });
  };
  await choose("暂停接入");
  await expect(terminal.getByRole("status")).toContainText("接入状态已变化");
  await expect(hasState("已暂停")).toBeVisible();
  assert.equal(detailReads.length, 3);
  assert.equal(writes.length, 3);

  const revoke = page.getByRole("dialog", { name: "解除终端接入" });
  const reason = revoke.getByRole("textbox", { name: "解除原因" });
  const confirm = revoke.getByRole("button", { name: "确认解除接入" });
  // TC-SAGE-008 — open the low-frequency command by keyboard and return to its trigger.
  await expect(trigger("绑定企微账号")).toBeVisible();
  const menu = await openTerminalMenu(page, terminal, true);
  await expect(menu).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  const revokeItem = menu.getByRole("menuitem", { name: "解除接入" });
  await expect(menu).toHaveAttribute("aria-activedescendant", await revokeItem.getAttribute("id"));
  await page.keyboard.press("Enter");
  await expect(revoke).toContainText("前台电脑");
  await expect(revoke).toContainText("客户端将失效，已绑定的账号会解绑");
  await expect(revoke).toContainText("重新下载新版专属 ZIP，解压后双击 Celt.exe");
  await expect(revoke.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await expect(confirm).toBeDisabled();
  await reason.fill("电脑丢失");
  await page.keyboard.press("Escape");
  await expect(revoke).toHaveCount(0);
  await expect(terminalMore(terminal)).toBeFocused();
  assert.equal(writes.length, 3);
  await expect(hasState("已暂停")).toBeVisible();

  // When Own is removed but Use remains, keep the terminal and drop the controls.
  reply = async (route) => {
    owner.access = { ...paused(4), allowedActions: [] };
    await route.fulfill({ status: 404, json: { code: "NOT_FOUND", requestId: "only-use" } });
  };
  await choose("恢复接入");
  await expect(terminal.getByRole("status")).toContainText("已失去接入管理权限");
  await expect(hasState("已暂停")).toBeVisible();
  const lostOwnMenu = await openTerminalMenu(page, terminal);
  await expect(lostOwnMenu.getByRole("menuitem", { name: /^(暂停|恢复|解除)接入$/ })).toHaveCount(0);
  await lostOwnMenu.press("Escape");
  assert.equal(detailReads.length, 4);

  const refresh = page.getByRole("button", { name: "刷新终端", exact: true });
  owner.access = paused(4);
  publish();
  await refresh.click();
  await choose("解除接入");
  await expect(reason).toHaveValue("");
  await reason.fill("电脑丢失");
  reply = (route) => route.fulfill({ status: 503, json: {
    code: "UNAVAILABLE", requestId: "isolation-unavailable",
  } });
  await confirm.click();
  await expect(revoke).toHaveCount(0);
  await expect(terminal.getByRole("status")).toContainText("本次操作暂未完成，请稍后重试");
  await expect(terminal.getByRole("status")).toContainText("isolation-unavailable");
  await expect(hasState("已暂停")).toBeVisible();
  await expect(trigger("核对接入状态")).toHaveCount(0);
  assert.equal(detailReads.length, 4);
  assert.equal(writes.length, 5);

  await choose("解除接入");
  await expect(reason).toHaveValue("");
  await expect(confirm).toBeDisabled();
  assert.equal(writes.length, 5);
  await reason.fill("  电脑丢失  ");
  reply = async (route) => {
    owner.access = { state: "revoked", version: 5, allowedActions: [], revocation: {
      operatorUserId: "2", changedAt: "2026-11-05T08:12:00.000Z", reason: "电脑丢失",
    } };
    await route.fulfill({ json: owner.access });
  };
  await confirm.click();
  await expect(revoke).toHaveCount(0);
  await expect(hasState("已解除接入")).toBeVisible();
  const audit = terminal.getByRole("region", { name: "接入变更记录" });
  await expect(audit.getByText("电脑丢失", { exact: true })).toBeVisible();
  await expect(audit.getByText("2", { exact: true })).toBeVisible();
  await expect(audit.locator("time")).toHaveAttribute("datetime", "2026-11-05T08:12:00.000Z");
  await expect(terminal).toContainText("从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe");
  await expect(trigger("绑定企微账号")).toHaveCount(0);
  const revokedMenu = await openTerminalMenu(page, terminal);
  await expect(revokedMenu.getByRole("menuitem", { name: /^(暂停|恢复|解除)接入$/ })).toHaveCount(0);
  await revokedMenu.press("Escape");
  assert.deepEqual(writes.at(-1), {
    action: "revoke", expectedVersion: 4, confirmed: true, reason: "电脑丢失",
  });
  assert.equal(writes.length, 6);

  // A delayed command response from a previous view cannot update a new visit.
  owner.access = registered(6);
  publish();
  await refresh.click();
  const delayed = Promise.withResolvers();
  reply = async (route) => {
    await delayed.promise;
    await route.fulfill({ json: paused(7) });
  };
  await choose("暂停接入");
  await expect.poll(() => writes.length).toBe(7);
  await go("空间概览");
  await expect(terminal).toHaveCount(0);
  await go("终端");
  await trigger("详情").click();
  await expect(hasState("已激活")).toBeVisible();
  const response = page.waitForResponse((value) => value.url().endsWith("/101/access"), { timeout: 200 });
  delayed.resolve();
  await response.catch(() => undefined);
  await expect(hasState("已激活")).toBeVisible();
  await expect(hasState("已暂停")).toHaveCount(0);
  assert.equal(detailReads.length, 4);

  detailFailure = 404;
  reply = async (route) => {
    setTerminals([user]);
    await route.fulfill({ status: 404, json: { code: "NOT_FOUND", requestId: "no-visibility" } });
  };
  await choose("暂停接入");
  await expect(page.getByRole("alert")).toContainText("当前无法查看该终端");
  await expect(terminal).toHaveCount(0);
  await expect(card("102")).toBeVisible();
  assert.equal(detailReads.length, 5);

  // The POST was authorized before Own was removed. A newer list already shows Use.
  detailFailure = undefined;
  owner.access = registered(8);
  publish();
  await refresh.click();
  const commandReply = Promise.withResolvers();
  reply = async (route) => {
    owner.access = { ...paused(9), allowedActions: [] };
    await commandReply.promise;
    await route.fulfill({ json: paused(9) });
  };
  await choose("暂停接入");
  await expect.poll(() => writes.length).toBe(9);
  await refresh.click();
  await expect(hasState("已暂停")).toBeVisible();
  const newListMenu = await openTerminalMenu(page, terminal);
  await expect(newListMenu.getByRole("menuitem", { name: "恢复接入" })).toHaveCount(0);
  commandReply.resolve();
  await expect(terminal.getByRole("status")).toContainText("接入状态已更新");
  await expect(newListMenu.getByRole("menuitem", { name: "恢复接入" })).toHaveCount(0);
  await newListMenu.press("Escape");

  // The original reconciliation read may also arrive after the list learned about permission loss.
  owner.access = paused(9);
  await refresh.click();
  const detailReply = Promise.withResolvers();
  delayDetail = async (route) => {
    const older = { ...owner, access: registered(10) };
    owner.access = registered(10, false);
    await detailReply.promise;
    await route.fulfill({ json: older });
  };
  reply = (route) => route.fulfill({ status: 503, json: {
    code: "RESULT_UNKNOWN", requestId: "version-and-own-change",
  } });
  await choose("恢复接入");
  await expect.poll(() => detailReads.length).toBe(6);
  await refresh.click();
  await expect(hasState("已激活")).toBeVisible();
  await expect(trigger("暂停接入")).toHaveCount(0);
  detailReply.resolve();
  await expect(terminal.getByRole("status")).toContainText("已核对当前终端接入状态");
  assert.equal(await trigger("暂停接入").count(), 0);
}
